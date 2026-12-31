"""One Mercury installation. Project a separate, customer-safe conversation from a ticket."""

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from typing import Literal, Annotated

import sqlalchemy as sa
from fastapi import HTTPException, Request, Response, Header, Depends
from pydantic import BaseModel, ConfigDict, Field

from . import store as db
from .investigator.provider import clean

APP = "mercury"
COOKIE = "cliff_mercury"
KIND = Literal["problem", "feature", "question", "feedback"]
Text = Annotated[str, Field(min_length=1, max_length=2400, pattern=r"\S")]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Login(Input):
    handle: str = Field(pattern=r"^[a-zA-Z0-9_-]{3,32}$")
    password: str = Field(min_length=10, max_length=128)
    signup: bool = Field(False, alias="register")


class Draft(Input):
    kind: KIND
    subject: str = Field(min_length=2, max_length=120, pattern=r"\S")
    body: Text
    expected: str = Field(default="", max_length=1000)
    context: str = Field(default="", max_length=1200)


class Reply(Input):
    body: Text


class Confirmation(Input):
    sequence: int = Field(gt=0)
    fixed: bool


class TeamReply(Reply):
    action: Literal["reply", "note", "ask", "accept", "defer", "decline", "resolve", "reopen"] = (
        "reply"
    )


def signature(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


def customer(conn, request):
    if (
        getattr(request.app.state, "walkthrough", False)
        and request.client
        and request.client.host == "127.0.0.1"
        and request.url.hostname in {"localhost", "127.0.0.1"}
    ):
        return db.row(conn, db.customers, "walkthrough")
    session = db.row(conn, db.sessions, signature(request.cookies.get(COOKIE, "")))
    if not session or session.expires <= db.now():
        raise HTTPException(401, "mercury_session_required")
    return db.row(conn, db.customers, session.customer)


def sign_in(conn, body, request, response):
    name = body.handle.lower()
    user = (
        conn.execute(sa.select(db.customers).where(db.customers.c.name == name)).mappings().first()
    )
    if body.signup and user:
        raise HTTPException(409, "name_taken")
    salt = user.salt if user else secrets.token_hex(16)
    proof = hashlib.scrypt(
        body.password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1, dklen=32
    ).hex()
    if body.signup:
        key = db.uid()
        conn.execute(
            db.customers.insert().values(id=key, name=name, salt=salt, password_hash=proof)
        )
    elif not user or not hmac.compare_digest(proof, user.password_hash):
        raise HTTPException(401, "invalid_customer_login")
    else:
        key = user.id
    conn.execute(
        db.sessions.delete().where(
            sa.or_(
                db.sessions.c.expires <= db.now(),
                db.sessions.c.id == signature(request.cookies.get(COOKIE, "")),
            )
        )
    )
    raw = secrets.token_urlsafe(32)
    conn.execute(
        db.sessions.insert().values(
            id=signature(raw),
            customer=key,
            expires=(datetime.now(UTC) + timedelta(days=7)).isoformat(),
        )
    )
    response.set_cookie(COOKIE, raw, httponly=True, samesite="strict", max_age=604800)
    return {"name": name}


def find(conn, key, owner=None):
    t = db.row(conn, db.threads, key)
    if not t or (owner and t.customer != owner) or db.row(conn, db.deleted, key):
        raise HTTPException(404, "thread_missing")
    return t


def message(conn, key, role, kind, body):
    stamp = db.now()
    conn.execute(
        db.messages.insert().values(
            ticket=key, sender=role, type=kind, body=clean(body), created=stamp
        )
    )
    conn.execute(db.threads.update().where(db.threads.c.id == key).values(updated=stamp))


def create(conn, user, body):
    description = "\n\n".join(
        filter(
            None,
            [
                body.subject,
                body.body,
                body.expected and "Expected: " + body.expected,
                body.context and "Context: " + body.context,
            ],
        )
    )
    key = db.create(conn, clean(description), "mercury")
    conn.execute(
        db.threads.insert().values(
            id=key,
            customer=user.id,
            kind=body.kind,
            subject=clean(body.subject),
            status="proposed" if body.kind == "feature" else "open",
            updated=db.now(),
        )
    )
    message(conn, key, "customer", "report", description)
    return {"id": key}


def reply(conn, t, actor, body, action):
    if action in ("accept", "defer", "decline"):
        if (
            actor not in ("engineer", "demo")
            or t.kind != "feature"
            or t.status not in ("proposed", "deferred")
            or (action == "defer" and t.status == "deferred")
        ):
            raise HTTPException(409, "decision_unavailable")
    elif action in ("resolve", "reopen"):
        if (action == "reopen") != (t.status == "resolved") or t.status in (
            "proposed",
            "deferred",
            "declined",
        ):
            raise HTTPException(409, "resolution_unavailable")
    status = {
        "accept": "accepted",
        "defer": "deferred",
        "decline": "declined",
        "resolve": "resolved",
        "ask": "waiting",
        "reopen": "open",
    }.get(action)
    if action == "ask" and t.status not in ("open", "waiting"):
        raise HTTPException(409, "question_unavailable")
    if actor == "customer" and t.status in ("waiting", "resolved"):
        status = "accepted" if t.kind == "feature" else "open"
    if action == "reopen" and t.kind == "feature":
        status = "accepted"
    if status:
        conn.execute(db.threads.update().where(db.threads.c.id == t.id).values(status=status))
    message(conn, t.id, actor, action, body)
    db.log(conn, actor, "conversation_" + action, t.id)
    return {"id": t.id}


def notify_verified(conn, run):
    ticket = db.row(conn, db.runs, run).ticket
    if db.row(conn, db.threads, ticket):
        message(
            conn,
            ticket,
            "engineer",
            "verified",
            "Mercury has been updated. The reported case passed after release. "
            "Please try the same steps and tell us if the issue is fixed.",
        )


def summary(conn, t):
    who = db.row(conn, db.customers, t.customer)
    latest = (
        conn.execute(
            sa.select(db.messages)
            .where(db.messages.c.ticket == t.id, db.messages.c.type != "note")
            .order_by(db.messages.c.id.desc())
            .limit(1)
        )
        .mappings()
        .one()
    )
    recent = (
        conn.execute(
            sa.select(db.runs)
            .where(db.runs.c.ticket == t.id)
            .order_by(db.runs.c.created.desc())
            .limit(1)
        )
        .mappings()
        .one()
    )
    label = {
        "running": "Investigating",
        "queued": "Investigation queued",
        "awaiting_engineer_review": "Under review",
        "approved": "Approved for release",
        "releasing": "Checking release",
        "verified": "Fix available",
        "rolled_back": "Previous version restored",
        "investigation_failed": "Investigation stopped",
        "release_failed": "Release failed",
        "repair_validation_failed": "Further work needed",
        "unable_to_reproduce": "More detail needed",
    }.get(recent.state)
    live = db.row(conn, db.live, "mercury") if recent.state == "verified" else None
    if latest.type == "reopened" and recent.state == "verified":
        label = "Reopened for engineering"
    return dict(
        can_confirm=bool(live and live.run == recent.id and latest.type == "verified"),
        id=t.id,
        subject=t.subject,
        kind=t.kind,
        status=t.status,
        updated=latest.created,
        author=who.name,
        last=latest.body[:180],
        sender=latest.sender,
        sequence=latest.id,
        progress=label,
    )


def conversation(conn, key, owner=None):
    t = find(conn, key, owner)
    query = sa.select(db.messages).where(db.messages.c.ticket == key)
    if owner:
        query = query.where(db.messages.c.type != "note")
    rows = conn.execute(query.order_by(db.messages.c.id)).mappings()
    return {**summary(conn, t), "messages": [dict(row) for row in rows]}


def protect(request: Request, response: Response, x_cliff: Annotated[str, Header()]):
    if x_cliff != "mercury" or request.headers.get("sec-fetch-site", "same-origin") not in (
        "same-origin",
        "none",
    ):
        raise HTTPException(403, "same_origin_only")
    response.headers["Cache-Control"] = "private, no-store"


def mount(app, read, engine, user):
    from fastapi import APIRouter

    routes = APIRouter(prefix="/portal/mercury", dependencies=[Depends(protect)])

    @routes.post("/session")
    def login(body: Login, request: Request, response: Response):
        with db.write(engine()) as conn:
            return sign_in(conn, body, request, response)

    @routes.delete("/session")
    def logout(request: Request, response: Response):
        with db.write(engine()) as conn:
            conn.execute(
                db.sessions.delete().where(
                    db.sessions.c.id == signature(request.cookies.get(COOKIE, ""))
                )
            )
        response.delete_cookie(COOKIE)
        return {"ok": True}

    @routes.get("/threads")
    def mine(request: Request):
        with read() as conn:
            owner = customer(conn, request)
            rows = conn.execute(
                sa.select(db.threads)
                .where(
                    db.threads.c.customer == owner.id,
                    db.threads.c.id.not_in(sa.select(db.deleted.c.id)),
                )
                .order_by(db.threads.c.updated.desc())
            ).mappings()
            return {"name": owner.name, "items": [summary(conn, row) for row in rows]}

    @routes.post("/threads", status_code=201)
    def submit(body: Draft, request: Request):
        with db.write(engine()) as conn:
            return create(conn, customer(conn, request), body)

    @routes.get("/threads/{key}")
    def history(key: str, request: Request):
        with read() as conn:
            return conversation(conn, key, customer(conn, request).id)

    @routes.post("/threads/{key}", status_code=201)
    def send(key: str, body: Reply, request: Request):
        with db.write(engine()) as conn:
            t = find(conn, key, customer(conn, request).id)
            return reply(conn, t, "customer", body.body, "reply")

    @routes.post("/threads/{key}/confirmation", status_code=201)
    def confirm(key: str, body: Confirmation, request: Request):
        with db.write(engine()) as conn:
            thread = find(conn, key, customer(conn, request).id)
            latest = summary(conn, thread)
            if not latest["can_confirm"] or latest["sequence"] != body.sequence:
                raise HTTPException(409, "verification_changed")
            state = "resolved" if body.fixed else "accepted" if thread.kind == "feature" else "open"
            action, text = (
                ("confirmed", "Fixed for me")
                if body.fixed
                else ("reopened", "Still happening. Please reopen this request.")
            )
            conn.execute(db.threads.update().where(db.threads.c.id == key).values(status=state))
            message(conn, key, "customer", action, text)
            db.log(conn, "customer", action, key)
            return {"id": key}

    app.include_router(routes)

    @app.get("/desk/{key}")
    def desk(key: str, actor: user):
        with read() as conn:
            result = conversation(conn, key)
            if actor == "preview":
                result["messages"] = [m for m in result["messages"] if m["type"] != "note"]
            return result

    @app.post("/desk/{key}", status_code=201)
    def answer(key: str, body: TeamReply, actor: user):
        if actor not in ("engineer", "support", "demo"):
            raise HTTPException(403, "team_required")
        if body.action not in ("reply", "ask", "note") and actor not in ("engineer", "demo"):
            raise HTTPException(403, "engineer_required")
        with db.write(engine()) as conn:
            return reply(conn, find(conn, key), actor, body.body, body.action)
