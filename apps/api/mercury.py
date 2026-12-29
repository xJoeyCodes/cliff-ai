"""Trusted in-process, loopback-only Mercury deployment slot for the demo."""

import json
import tempfile
from pathlib import Path
from threading import RLock
from types import ModuleType

import sqlalchemy as sa
from fastapi.testclient import TestClient
from starlette.responses import JSONResponse

from apps.api import store as db, review
from sandbox.manager import PROFILES
from sandbox.policy import digest
from sandbox.engine.worker import observe


def load(source: bytes, folder):
    # Only the trusted Git fixture and one policy-checked data-line edit reach this loader.
    mod = ModuleType("mercury_live")
    mod.__file__ = str(Path(folder, "shop.py"))
    exec(compile(source, mod.__file__, "exec"), mod.__dict__)
    return mod.app


def health(app):
    with TestClient(app) as client:
        response = client.get("/shop")
        review.ensure(response.status_code == 200 and response.json()["products"])


def regression(app, scope):
    spec, _, expected = PROFILES[scope]
    with TestClient(app) as client:
        observation = observe({"spec": spec}, client)
        review.ensure(all(observation.get(k) == v for k, v in expected.items()))
        client.post("/reset").raise_for_status()
        return observation


class Live:
    def __init__(self, engine):
        self.engine = engine
        self.guard = RLock()
        self.workspace = None
        self.active = None
        self.revision = None

    def ready(self):
        with self.guard:
            if self.active is not None:
                return
            files = review.fixture()
            original = files["shop.py"]
            target = original
            with db.write(self.engine) as conn:
                current = db.row(conn, db.live, "mercury")
                if current is None:
                    conn.execute(
                        db.live.insert().values(id="mercury", revision=digest(original), run="")
                    )
                elif current.run:
                    item = db.row(conn, db.candidates, current.run)
                    run = db.row(conn, db.runs, current.run)
                    approval = db.row(conn, db.decisions, current.run)
                    review.ensure(
                        run.state == "verified"
                        and approval.decision == "approve"
                        and approval.actor == "engineer"
                    )
                    review.ensure(json.loads(approval.binding) == review.binding(item).model_dump())
                    target = review.verified(conn, current.run, review.binding(item))
                review.ensure(current is None or current.revision == digest(target))
            self.workspace = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
            Path(self.workspace.name, "index.html").write_bytes(files["index.html"])
            app = load(target, self.workspace.name)
            health(app)
            self.active = app
            self.revision = digest(target)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            await receive()
            await send({"type": "lifespan.startup.complete"})
            await receive()
            await send({"type": "lifespan.shutdown.complete"})
            return
        with self.guard:
            current = self.active
            revision = self.revision
        if current is None:
            return await JSONResponse({"status": "offline"}, status_code=503)(scope, receive, send)
        if scope["path"] == "/_revision":
            return await JSONResponse({"revision": revision})(scope, receive, send)
        await current(scope, receive, send)

    def close(self):
        if self.workspace:
            self.workspace.cleanup()


def claim(engine, slot, key, expected, actor):
    slot.ready()
    with db.write(engine) as conn:
        review.check_approval(conn, key, expected, "approved")
        previous = db.row(conn, db.live, "mercury")
        review.ensure(
            previous and previous.revision == slot.revision == digest(review.fixture()["shop.py"])
        )
        review.ensure(
            not conn.scalar(
                sa.select(db.releases.c.id).where(
                    sa.or_(
                        db.releases.c.state.in_(["releasing", "recovery_failed"]),
                        db.releases.c.run == key,
                    )
                )
            )
        )
        rid = db.uid()
        conn.execute(
            db.releases.insert().values(
                id=rid,
                run=key,
                state="releasing",
                actor=actor,
                previous=previous.revision,
                candidate=expected.revision,
                created=db.now(),
                detail="Claimed approved change",
            )
        )
        db.log(conn, actor, "release_requested", rid)
        db.emit(conn, rid, "state", "releasing")
        db.transition(conn, key, "releasing", actor)
        return rid


def finish(conn, item, state, detail):
    conn.execute(
        db.releases.update().where(db.releases.c.id == item.id).values(state=state, detail=detail)
    )
    db.transition(conn, item.run, state, terminal=True)
    db.log(conn, "system", state, item.id)
    db.emit(conn, item.id, "state", state, detail, terminal=True)


def promote(engine, slot, rid, expected):
    with slot.guard:
        previous = slot.active, slot.revision
        changed = False
        try:
            with db.write(engine) as conn:
                item = db.row(conn, db.releases, rid)
                review.ensure(item and item.state == "releasing")
                source = review.check_approval(conn, item.run, expected, "releasing")
                current = db.row(conn, db.live, "mercury")
                review.ensure(
                    item.previous
                    == slot.revision
                    == current.revision
                    == digest(review.fixture()["shop.py"])
                )
                review.ensure(item.candidate == digest(source) and not current.run)
                scope = db.row(conn, db.runs, item.run).scope
                target = load(source, slot.workspace.name)
                slot.active, slot.revision = target, digest(source)
                changed = True
                health(slot.active)
                observed = regression(slot.active, scope)
                review.ensure(slot.revision == expected.revision)
                result = conn.execute(
                    db.live.update()
                    .where(db.live.c.id == "mercury", db.live.c.revision == item.previous)
                    .values(revision=slot.revision, run=item.run)
                )
                review.ensure(result.rowcount == 1)
                db.emit(conn, rid, "health", "passed")
                # Other approvals still refer to the previous baseline. Keep decisions for audit.
                for other in (
                    conn.execute(sa.select(db.runs.c.id).where(db.runs.c.state == "approved"))
                    .scalars()
                    .all()
                ):
                    conn.execute(
                        db.candidates.update()
                        .where(db.candidates.c.id == other)
                        .values(status="stale")
                    )
                    db.transition(conn, other, "approval_invalidated", terminal=True)
                from apps.api.desk import notify_verified

                finish(conn, item, "verified", json.dumps(observed))
                notify_verified(conn, item.run)
        except Exception:
            slot.active, slot.revision = previous
            outcome = "release_failed"
            detail = "Pre-activation verification failed"
            if changed:
                try:
                    health(slot.active)
                    outcome = "rolled_back"
                    detail = "Post-deployment check failed. Prior version restored and healthy."
                except Exception:
                    outcome = "recovery_failed"
                    detail = "Restoration health unknown. Stop releases."
                    slot.active = None
                    slot.revision = None
            with db.write(engine) as conn:
                item = db.row(conn, db.releases, rid)
                if item and item.state == "releasing":
                    finish(conn, item, outcome, detail)
