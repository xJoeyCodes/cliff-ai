"""One local investigation lane. Only the controller creates engine instances."""

import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import sqlalchemy as sa

from apps.api import store as db
from apps.api.investigator.graph import Engine, Case
from apps.api.investigator.provider import Gemini, Blocked
from packages.contracts.models import Ticket
from sandbox.policy import digest


def factory(scope, sink):
    return Engine(Gemini(), scope, sink=sink)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


TESTS = {"register_regression_test", "run_regression_test", "run_existing_tests"}


def records(case):
    return [
        (str(index), canonical(item.model_dump()))
        for index, item in enumerate(case.evidence)
        if item.operation in TESTS
    ]


def proof(case):
    return digest(canonical(Case.model_validate_json(case.model_dump_json()).model_dump()).encode())


class Recorder:
    def __init__(self, engine, key, stop):
        self.engine = engine
        self.key = key
        self.stop = stop
        self.count = 0
        self.indices = set()
        self.pending = {}

    def artifact(self, key, data):
        if digest(data) != key or len(data) > 500000 or not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("invalid artifact")
        self.pending[key] = data

    def save(self, conn, case):
        for key, data in self.pending.items():
            conn.execute(
                db.artifacts.insert()
                .prefix_with("OR IGNORE")
                .values(id=db.uid(), run=self.key, digest=key, body=data)
            )
        self.pending.clear()
        for index, data in records(case):
            if index not in self.indices:
                conn.execute(
                    db.results.insert().values(id=db.uid(), run=self.key, position=index, data=data)
                )
                self.indices.add(index)
        conn.execute(
            db.runs.update().where(db.runs.c.id == self.key).values(snapshot=case.model_dump_json())
        )
        for event in case.events[self.count :]:
            db.emit(conn, self.key, event.kind, case.stage, event.model_dump_json())
        self.count = len(case.events)

    def __call__(self, case):
        with db.write(self.engine) as conn:
            if not self.stop.is_set() and db.row(conn, db.runs, self.key).state == "running":
                self.save(conn, case)


class Jobs:
    def __init__(self, engine):
        self.engine = engine
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="investigation")
        self.running = {}

    def close(self):
        with db.mutex:
            for flag in self.running.values():
                flag.set()
        self.pool.shutdown(wait=True, cancel_futures=True)

    def schedule(self, key, patch=None):
        flag = Event()
        with db.mutex:
            self.running[key] = flag
            self.pool.submit(self.worker, key, flag, patch)

    def worker(self, key, stop, patch=None):
        try:
            with db.write(self.engine) as conn:
                run = db.row(conn, db.runs, key)
                if run.state != "queued":
                    return
                ticket = Ticket(description=db.row(conn, db.tickets, run.ticket).description)
                db.transition(conn, key, "running")
            sink = Recorder(self.engine, key, stop)

            async def execute():
                if patch is not None:
                    from apps.api.revisions import replay

                    return await replay(ticket, run.scope, patch, sink, stop)
                agent = factory(run.scope, sink)
                task = asyncio.create_task(agent.run(ticket))
                while not task.done():
                    if stop.is_set():
                        agent.cancel()
                    await asyncio.wait([task], timeout=0.2)
                return await task

            case = Case.model_validate(asyncio.run(execute()))
            with db.write(self.engine) as conn:
                if stop.is_set() or db.row(conn, db.runs, key).state == "cancelling":
                    db.transition(conn, key, "cancelled", terminal=True)
                    return
                if case.ticket != ticket or case.scope != run.scope:
                    raise ValueError("mismatched result")
                sink.save(conn, case)
                if case.diff and case.candidate:
                    conn.execute(
                        db.candidates.insert().values(
                            id=key,
                            baseline=case.baseline,
                            digest=digest(case.diff.encode()),
                            revision=case.candidate,
                            diff=case.diff,
                            proof=proof(case),
                            status="pending",
                        )
                    )
                db.transition(conn, key, case.stage, terminal=True)
        except Exception as exc:
            with db.write(self.engine) as conn:
                state = "cancelled" if stop.is_set() else "investigation_failed"
                reason = (
                    "provider_configuration"
                    if isinstance(exc, (Blocked, KeyError))
                    else "worker_error"
                )
                db.emit(conn, key, "error", state, reason)
                db.transition(conn, key, state, terminal=True)
        finally:
            with db.mutex:
                self.running.pop(key, None)


def checks(conn, key):
    return dict(
        conn.execute(
            sa.select(db.results.c.position, db.results.c.data).where(db.results.c.run == key)
        ).all()
    )
