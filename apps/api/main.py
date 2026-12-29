from typing import Literal
from fastapi import Query, Request
from apps.api import review, mercury, desk
from apps.api.execution import canonical
from concurrent.futures import ThreadPoolExecutor
import asyncio
import hmac
import json
import os
import re
from contextlib import asynccontextmanager, contextmanager
from typing import Annotated

import sqlalchemy as sa
from starlette.exceptions import HTTPException as StarletteHTTPException
from fastapi import FastAPI, Depends, HTTPException, Header
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

from packages.contracts.models import Investigation, Ticket
from apps.api.investigator.graph import Case
from apps.api.investigator.provider import clean
from apps.api import store as db
from apps.api.execution import Jobs
from sandbox.manager import Invocation
from sandbox.policy import Scope, digest, apply, delta
from sandbox.manager import REV, PROFILES
from apps.api.execution import proof

engine = sa.create_engine(
    os.getenv("CLIFF_DATABASE_URL", "sqlite:///./cliff.db"),
    hide_parameters=True,
    connect_args={"check_same_thread": False, "timeout": 10},
)


@asynccontextmanager
async def lifespan(app):
    db.migrate(engine)
    app.state.jobs = Jobs(engine)
    app.state.live = mercury.Live(engine)
    app.state.releaser = ThreadPoolExecutor(max_workers=1, thread_name_prefix="release")
    try:
        yield
    finally:
        await asyncio.to_thread(app.state.jobs.close)
        await asyncio.to_thread(app.state.releaser.shutdown)
        app.state.live.close()
        engine.dispose()


class Error(BaseModel):
    error: str


app = FastAPI(
    title="Cliff operator API",
    version="0.5",
    lifespan=lifespan,
    responses={n: {"model": Error} for n in (401, 403, 404, 409, 422, 500)},
)


@app.exception_handler(StarletteHTTPException)
async def problem(request, exc):
    return JSONResponse({"error": str(exc.detail)}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"error": "invalid_request"}, status_code=422)


@app.exception_handler(Exception)
async def unavailable(request, exc):
    return JSONResponse({"error": "service_failure"}, status_code=500)


@contextmanager
def read():
    with db.mutex, engine.connect() as conn:
        yield conn


def get(conn, table, key):
    if isinstance(key, str) and not re.fullmatch("[a-f0-9]{32}", key):
        raise HTTPException(404, "unknown_record")
    found = db.row(conn, table, key)
    if found is None or (table is db.tickets and db.row(conn, db.deleted, key)):
        raise HTTPException(404, "unknown_record")
    return found


def require(condition):
    if not condition:
        raise HTTPException(409, "transition_denied")


bearer = HTTPBearer(auto_error=False)


def identity(
    auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)], request: Request = None
):
    if (
        auth
        and auth.credentials == "local-preview"
        and request is not None
        and getattr(request.app.state, "preview", False)
        and (
            request.method == "GET"
            or (
                getattr(request.app.state, "demo_chat", False)
                and request.method == "POST"
                and request.scope["route"].path == "/desk/{key}"
            )
        )
        and request.client
        and request.client.host == "127.0.0.1"
        and request.url.hostname in {"localhost", "127.0.0.1"}
    ):
        return "demo" if getattr(request.app.state, "demo_chat", False) else "preview"
    if auth:
        with read() as conn:
            users = conn.execute(sa.select(db.identities)).all()
        matches = [
            u
            for u in users
            if len(token := os.getenv("CLIFF_" + u.id.upper() + "_TOKEN", "")) >= 16
            and hmac.compare_digest(token.encode(), auth.credentials.encode())
        ]
        if len(matches) == 1:
            return matches[0].capability
    raise HTTPException(401, "authentication_required")


def engineer(request: Request, actor: Annotated[str, Depends(identity)]):
    # The demo reader gets the same queue metadata as support and two
    # additional read endpoints. Evidence, audit and mutations remain private.
    if (
        actor in ("preview", "demo")
        and request.method == "GET"
        and request.scope["route"].path
        in {"/mercury", "/releases", "/releases/{key}", "/releases/{key}/events"}
    ):
        return actor
    if actor != "engineer":
        raise HTTPException(403, "engineer_required")
    return actor


User = Annotated[str, Depends(identity)]
Engineer = Annotated[str, Depends(engineer)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Start(Input):
    scope: Scope


class Receipt(BaseModel):
    id: str
    state: str


class Status(Receipt):
    ticket: str
    scope: str
    created: str
    reason: str | None = None
    investigation: str | None = None
    stage: str | None = None
    usage: dict[str, int | float] | None = None
    simulated: bool | None = None


class Detail(BaseModel):
    id: str
    description: str
    created: str
    author: str
    conversation: dict | None = None
    investigations: list[Status] = []


class Artifact(BaseModel):
    id: str
    digest: str
    size: int


class Evidence(BaseModel):
    tools: list[Invocation]
    artifacts: list[Artifact]


class Test(BaseModel):
    position: int
    observation: Invocation


class Diff(BaseModel):
    baseline: str
    digest: str
    revision: str
    diff: str
    proof: str
    status: str


class Audit(BaseModel):
    id: str
    actor: str
    action: str
    subject: str
    created: str


def status(item):
    snapshot = json.loads(item.snapshot)
    return Status(
        **item,
        reason=snapshot.get("failure"),
        investigation=snapshot.get("id"),
        stage=snapshot.get("stage"),
        usage=snapshot.get("usage"),
        simulated=snapshot.get("simulated"),
    )


def snapshot(conn, key):
    value = get(conn, db.runs, key).snapshot
    if value == "{}":
        raise HTTPException(409, "no_evidence")
    return Case.model_validate_json(value)


@app.get("/health")
def health() -> dict[str, str]:
    with read() as conn:
        conn.execute(sa.select(1))
    return {"status": "ok"}


@app.post("/tickets", status_code=201)
def submit(
    ticket: Ticket, auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)] = None
) -> Investigation:
    author = identity(auth) if auth else "intake"
    ticket = Ticket(description=clean(ticket.description))
    with db.write(engine) as conn:
        key = db.create(conn, ticket.description, author)
    return Investigation(id=key, ticket=ticket, state="triaging")


class SessionInfo(BaseModel):
    capability: str
    scopes: list[Scope]


@app.get("/session")
def session_info(actor: User) -> SessionInfo:
    from sandbox.manager import PROFILES

    return SessionInfo(capability=actor, scopes=list(PROFILES) if actor == "engineer" else [])


@app.get("/tickets")
def tickets(
    actor: User,
    offset: int = 0,
    q: Annotated[str, Query(max_length=160)] = "",
    queue: Literal["all", "investigations", "reviews"] = "all",
) -> list[Detail]:
    with read() as conn:
        statement = sa.select(db.tickets).where(db.tickets.c.id.not_in(sa.select(db.deleted.c.id)))
        if q.strip():
            needle = q.strip().lower()
            statement = statement.where(
                sa.or_(
                    sa.func.lower(db.tickets.c.description).contains(needle, autoescape=True),
                    db.tickets.c.id.contains(needle, autoescape=True),
                    sa.exists(
                        sa.select(db.runs.c.id).where(
                            db.runs.c.ticket == db.tickets.c.id,
                            db.runs.c.id.contains(needle, autoescape=True),
                        )
                    ),
                )
            )
        if queue != "all":
            match = (
                db.runs.c.state == "awaiting_engineer_review"
                if queue == "reviews"
                else db.runs.c.scope != ""
            )
            statement = statement.where(
                sa.exists(sa.select(db.runs.c.id).where(db.runs.c.ticket == db.tickets.c.id, match))
            )
        page = {
            row.id: Detail(**row)
            for row in conn.execute(
                statement.order_by(db.tickets.c.created.desc(), db.tickets.c.id)
                .limit(100)
                .offset(max(offset, 0))
            ).mappings()
        }
        if page:
            for run in conn.execute(
                sa.select(db.runs)
                .where(db.runs.c.ticket.in_(list(page)))
                .order_by(db.runs.c.created.desc())
            ).mappings():
                page[run.ticket].investigations.append(status(run))
        if page and queue == "all":
            for thread in conn.execute(
                sa.select(db.threads).where(db.threads.c.id.in_(list(page)))
            ).mappings():
                page[thread.id].conversation = desk.summary(conn, thread)
    return list(page.values())


@app.delete("/tickets/{key}")
def delete_ticket(key: str, actor: Engineer) -> Receipt:
    with db.write(engine) as conn:
        get(conn, db.tickets, key)
        states = conn.execute(sa.select(db.runs.c.state).where(db.runs.c.ticket == key)).scalars()
        require(
            not set(states).intersection(
                {
                    "queued",
                    "running",
                    "cancelling",
                    "approved",
                    "releasing",
                    "awaiting_engineer_review",
                }
            )
        )
        conn.execute(db.deleted.insert().values(id=key, actor=actor, created=db.now()))
        db.log(conn, actor, "ticket_deleted", key)
    return Receipt(id=key, state="deleted")


@app.get("/tickets/{key}")
def ticket(key: str, actor: User) -> Detail:
    with read() as conn:
        items = conn.execute(
            sa.select(db.runs).where(db.runs.c.ticket == key).order_by(db.runs.c.created)
        ).mappings()
        ticket = get(conn, db.tickets, key)
        thread = db.row(conn, db.threads, key)
        return Detail(
            **ticket,
            conversation=desk.summary(conn, thread) if thread else None,
            investigations=[status(item) for item in items],
        )


@app.post("/tickets/{key}/investigations", status_code=202)
def start(key: str, body: Start, actor: Engineer) -> Receipt:
    with db.write(engine) as conn:
        get(conn, db.tickets, key)
        thread = db.row(conn, db.threads, key)
        if thread:
            require(
                thread.status not in ("resolved", "declined", "proposed", "deferred", "waiting")
            )
            # Preserve historical proofs. Take a single bounded customer-only
            # snapshot when launching the first investigation.
            if db.row(conn, db.runs, key).state == "triaging":
                context = conn.execute(
                    sa.select(db.messages.c.body)
                    .where(db.messages.c.ticket == key, db.messages.c.sender == "customer")
                    .order_by(db.messages.c.id)
                ).scalars()
                description = "\n\nCustomer update: ".join(context)
                require(len(description) <= 8000)
                conn.execute(
                    db.tickets.update()
                    .where(db.tickets.c.id == key)
                    .values(description=description)
                )
        states = (
            conn.execute(sa.select(db.runs.c.state).where(db.runs.c.ticket == key)).scalars().all()
        )
        require(
            not set(states).intersection(
                {
                    "queued",
                    "running",
                    "cancelling",
                    "approved",
                    "releasing",
                    "awaiting_engineer_review",
                }
            )
        )
        if db.row(conn, db.runs, key).state != "triaging":
            other = db.uid()
            conn.execute(
                db.runs.insert().values(
                    id=other,
                    ticket=key,
                    state="triaging",
                    scope="",
                    snapshot="{}",
                    created=db.now(),
                )
            )
            key = other
        db.transition(conn, key, "queued", actor, scope=body.scope)
    app.state.jobs.schedule(key)
    return Receipt(id=key, state="queued")


@app.get("/investigations/{key}")
def investigation(key: str, actor: User) -> Status:
    with read() as conn:
        result = status(get(conn, db.runs, key))
        if result.state == "investigation_failed" and not result.reason:
            reason = conn.scalar(
                sa.select(db.feed.c.detail)
                .where(db.feed.c.topic == key, db.feed.c.kind == "error")
                .order_by(db.feed.c.id.desc())
                .limit(1)
            )
            if reason in {"provider_configuration", "worker_error"}:
                result.reason = reason
        return result


@app.post("/investigations/{key}/cancel", status_code=202)
def cancel(key: str, actor: Engineer) -> Receipt:
    with db.write(engine) as conn:
        state = get(conn, db.runs, key).state
        require(state in ("queued", "running"))
        result = "cancelled" if state == "queued" else "cancelling"
        db.transition(conn, key, result, actor, terminal=result == "cancelled")
        if key in app.state.jobs.running:
            app.state.jobs.running[key].set()
    return Receipt(id=key, state=result)


@app.get("/investigations/{key}/evidence")
def evidence(key: str, actor: Engineer) -> Evidence:
    with read() as conn:
        refs = conn.execute(
            sa.select(
                db.artifacts.c.id,
                db.artifacts.c.digest,
                sa.func.length(db.artifacts.c.body).label("size"),
            ).where(db.artifacts.c.run == key)
        ).mappings()
        return Evidence(
            tools=snapshot(conn, key).evidence, artifacts=[Artifact(**item) for item in refs]
        )


@app.get(
    "/investigations/{key}/artifacts/{artifact}",
    response_class=Response,
    responses={200: {"content": {"image/png": {}}}},
)
def artifact(key: str, artifact: str, actor: Engineer):
    with read() as conn:
        item = get(conn, db.artifacts, artifact)
        if item.run != key or digest(item.body) != item.digest:
            raise HTTPException(404, "unknown_artifact")
        return Response(
            item.body,
            media_type="image/png",
            headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
        )


@app.get("/investigations/{key}/diff")
def diff(key: str, actor: Engineer) -> Diff:
    with read() as conn:
        return Diff(**get(conn, db.candidates, key))


@app.get("/investigations/{key}/tests")
def tests(key: str, actor: Engineer) -> list[Test]:
    with read() as conn:
        get(conn, db.runs, key)
        items = conn.execute(sa.select(db.results).where(db.results.c.run == key)).mappings()
        return sorted(
            [
                Test(
                    position=int(item.position),
                    observation=Invocation.model_validate_json(item.data),
                )
                for item in items
            ],
            key=lambda t: t.position,
        )


@app.get("/audit")
def history(actor: Engineer, offset: int = 0) -> list[Audit]:
    with read() as conn:
        return [
            Audit(**item)
            for item in conn.execute(
                sa.select(db.audit)
                .order_by(db.audit.c.created.desc())
                .limit(200)
                .offset(max(offset, 0))
            ).mappings()
        ]


def read_case(case_id):
    with read() as conn:
        item = get(conn, db.runs, case_id)
        return Status(**item)


def events(key, cursor=0):
    def batch():
        with read() as conn:
            return conn.execute(
                sa.select(db.feed)
                .where(db.feed.c.topic == key, db.feed.c.id > cursor)
                .order_by(db.feed.c.id)
                .limit(100)
            ).all()

    async def stream():
        nonlocal cursor
        idle = 0
        while True:
            entries = await asyncio.to_thread(batch)
            for item in entries:
                cursor = item.id
                body = json.dumps(dict(item._mapping))
                yield f"id: {cursor}\nevent: {item.kind}\ndata: {body}\n\n"
                if item.terminal and item == entries[-1] and len(entries) < 100:
                    return
            if entries:
                idle = 0
                continue
            await asyncio.sleep(0.25)
            idle += 1
            if idle % 40 == 0:
                yield ": heartbeat\n\n"

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


def subscribe(target, key, cursor):
    with read() as conn:
        get(conn, target, key)
        if cursor and cursor != "0":
            require(re.fullmatch("[0-9]{1,18}", cursor))
            entry = get(conn, db.feed, int(cursor))
            require(entry.topic == key)
            if entry.terminal and not conn.scalar(
                sa.select(db.feed.c.id).where(db.feed.c.topic == key, db.feed.c.id > entry.id)
            ):
                return Response(status_code=204)
    return events(key, int(cursor or 0))


@app.get(
    "/investigations/{key}/events",
    response_class=StreamingResponse,
    responses={
        200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}},
        204: {"description": "Terminal cursor"},
    },
)
def activity(
    key: str,
    last_event_id: Annotated[str | None, Header()] = None,
    auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)] = None,
):
    with read() as conn:
        get(conn, db.runs, key)
    identity(auth)
    return subscribe(db.runs, key, last_event_id)


@app.exception_handler(review.Denied)
async def denied(request, exc):
    with db.write(engine) as conn:
        db.log(conn, "engineer", "verification_denied", request.path_params.get("key", "")[:32])
    return JSONResponse({"error": "unverified_or_stale"}, status_code=409)


class Record(BaseModel):
    actor: str
    decision: str
    binding: review.Binding
    created: str
    comment: str


class Assessment(BaseModel):
    investigation: str
    execution: str
    provider: str
    description: str
    stage: str
    baseline: str
    candidate: str | None
    observations: list[dict]
    proposed_causes: list[dict]
    proposed_edits: list[dict]
    validation: list[dict]
    risk: str = "Synthetic fixture only. Human review required."
    model_config = ConfigDict(extra="allow")


@app.get("/investigations/{key}/report")
def assessment(key: str, actor: Engineer) -> Assessment:
    from apps.api.investigator.bundle import summary

    with read() as conn:
        return Assessment.model_validate(jsonable_encoder(summary(snapshot(conn, key))))


class Target(BaseModel):
    revision: str | None
    run: str | None
    baseline: str
    ready: bool
    busy: bool


@app.get("/mercury")
def target(actor: Engineer) -> Target:
    slot = app.state.live
    with slot.guard, read() as conn:
        current = db.row(conn, db.live, "mercury")
        pending = conn.scalar(
            sa.select(db.releases.c.id).where(
                db.releases.c.state.in_(["releasing", "recovery_failed"])
            )
        )
        return Target(
            revision=slot.revision,
            run=current.run if current and current.run else None,
            baseline=digest(review.fixture()["shop.py"]),
            ready=slot.active is not None,
            busy=bool(pending),
        )


class Review(BaseModel):
    ticket: Ticket
    scope: str
    stage: str
    report: Assessment
    change: Diff
    verified: bool
    decision: Record | None


@app.get("/investigations/{key}/review")
def review_case(key: str, actor: Engineer) -> Review:
    from apps.api.investigator.bundle import summary

    with read() as conn:
        run = get(conn, db.runs, key)
        case = snapshot(conn, key)
        item = get(conn, db.candidates, key)
        decision = db.row(conn, db.decisions, key)
        try:
            review.verified(conn, key, review.binding(item))
            pointer = db.row(conn, db.live, "mercury")
            valid = not pointer or pointer.run in ("", key)
        except review.Denied:
            valid = False
        return Review(
            ticket=Ticket(description=get(conn, db.tickets, run.ticket).description),
            scope=run.scope,
            stage=run.state,
            report=Assessment.model_validate(jsonable_encoder(summary(case))),
            change=Diff(**item),
            verified=valid,
            decision=Record(**{**decision, "binding": json.loads(decision.binding)})
            if decision
            else None,
        )


@app.post("/investigations/{key}/review", status_code=201)
def decide(key: str, body: review.Decision, actor: Engineer) -> Record:
    with db.write(engine) as conn:
        run = get(conn, db.runs, key)
        candidate = get(conn, db.candidates, key)
        require(
            run.state == "awaiting_engineer_review"
            and candidate.status == "pending"
            and not db.row(conn, db.decisions, key)
        )
        bound = review.binding(candidate)
        require(bound.model_dump() == body.model_dump(include=set(review.Binding.model_fields)))
        outcome = "rejected"
        if body.decision == "approve":
            review.verified(conn, key, bound)
            active = db.row(conn, db.live, "mercury")
            require(not active or active.revision == digest(review.fixture()["shop.py"]))
            outcome = "approved"
        record = Record(
            actor=actor,
            decision=body.decision,
            created=db.now(),
            comment=clean(body.comment),
            binding=bound,
        )
        conn.execute(
            db.decisions.insert().values(
                id=key,
                **record.model_dump(exclude={"binding"}),
                binding=canonical(bound.model_dump()),
            )
        )
        conn.execute(db.candidates.update().where(db.candidates.c.id == key).values(status=outcome))
        db.transition(conn, key, outcome, actor, terminal=True)
        return record


class Revision(review.Binding):
    line: str = Field(min_length=1, max_length=240, pattern=r"^[^\r\n\x00]+$")


class Workspace(BaseModel):
    source: str
    position: int


def candidate_source(conn, key):
    run = get(conn, db.runs, key)
    item = get(conn, db.candidates, key)
    require(item.baseline == REV and digest(item.diff.encode()) == item.digest)
    original = review.fixture()["shop.py"]
    try:
        source = apply(original, item.diff, run.scope)
    except (ValueError, IndexError) as error:
        raise HTTPException(409, "invalid_candidate") from error
    require(digest(source) == item.revision)
    return run, item, original, source


@app.get("/investigations/{key}/workspace")
def workspace(key: str, actor: Engineer) -> Workspace:
    with read() as conn:
        _, _, original, source = candidate_source(conn, key)
        position = next(
            i for i, (a, b) in enumerate(zip(original.splitlines(), source.splitlines())) if a != b
        )
        return Workspace(source=source.decode(), position=position)


@app.post("/investigations/{key}/revisions", status_code=202)
def revise(key: str, body: Revision, actor: Engineer) -> Receipt:
    with db.write(engine) as conn:
        run, item, original, source = candidate_source(conn, key)
        require(
            run.state in ("awaiting_engineer_review", "repair_validation_failed")
            and item.status == "pending"
            and not db.row(conn, db.decisions, key)
            and body.model_dump(exclude={"line"}) == review.binding(item).model_dump()
        )
        case = snapshot(conn, key)
        require(
            not case.simulated
            and case.frozen == PROFILES[run.scope][0]
            and case.stage == run.state
            and case.diff == item.diff
            and case.candidate == item.revision
            and proof(case) == item.proof
        )
        if run.state == "awaiting_engineer_review":
            review.verified(conn, key, review.binding(item))
        active = db.row(conn, db.live, "mercury")
        require(not active or active.revision == digest(original))
        lines = source.decode().splitlines(True)
        for index, old in enumerate(original.decode().splitlines(True)):
            if old != lines[index]:
                lines[index] = body.line + "\n"
                break
        updated = "".join(lines).encode()
        patch = delta(original, updated)
        try:
            require(apply(original, patch, run.scope) == updated)
        except (IndexError, ValueError) as error:
            raise HTTPException(422, "outside_scope") from error

        # Retire the old binding atomically. Preserve its evidence and diff.
        child = db.uid()
        conn.execute(
            db.candidates.update().where(db.candidates.c.id == key).values(status="superseded")
        )
        db.transition(conn, key, "invalidated", actor, terminal=True)
        conn.execute(
            db.runs.insert().values(
                id=child,
                ticket=run.ticket,
                state="triaging",
                scope=run.scope,
                snapshot="{}",
                created=db.now(),
            )
        )
        db.transition(conn, child, "queued", actor)
        db.emit(conn, child, "revision_requested", "queued", key)
    app.state.jobs.schedule(child, patch)
    return Receipt(id=child, state="queued")


class ReleaseInfo(BaseModel):
    id: str
    run: str
    state: str
    actor: str
    previous: str
    candidate: str
    created: str
    detail: str


@app.post("/investigations/{key}/releases", status_code=202)
def release(key: str, body: review.Binding, actor: Engineer) -> Receipt:
    with read() as conn:
        get(conn, db.runs, key)
    rid = mercury.claim(engine, app.state.live, key, body, actor)
    app.state.releaser.submit(mercury.promote, engine, app.state.live, rid, body)
    return Receipt(id=rid, state="releasing")


@app.get("/releases")
def releases(actor: Engineer) -> list[ReleaseInfo]:
    with read() as conn:
        return [
            ReleaseInfo(**row)
            for row in conn.execute(
                sa.select(db.releases).order_by(db.releases.c.created.desc())
            ).mappings()
        ]


@app.get("/releases/{key}")
def release_info(key: str, actor: Engineer) -> ReleaseInfo:
    with read() as conn:
        return ReleaseInfo(**get(conn, db.releases, key))


@app.get(
    "/releases/{key}/events",
    response_class=StreamingResponse,
    responses={
        200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}},
        204: {"description": "Terminal cursor"},
    },
)
def release_events(
    key: str, actor: Engineer, last_event_id: Annotated[str | None, Header()] = None
):
    return subscribe(db.releases, key, last_event_id)


desk.mount(app, read, lambda: engine, User)
