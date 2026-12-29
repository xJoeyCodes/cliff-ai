"""Single-process SQLite repository. Use one immediate write transaction per transition."""

from contextlib import contextmanager
from datetime import UTC, datetime
from threading import RLock
from uuid import uuid4

import sqlalchemy as sa

from packages.contracts.models import Investigation
from apps.api.investigator.provider import clean

metadata = sa.MetaData()
mutex = RLock()


def table(name, *fields, unique=()):
    return sa.Table(
        name,
        metadata,
        sa.Column("id", sa.String, primary_key=True),
        *(sa.Column(field, sa.String, nullable=False) for field in fields),
        *(sa.UniqueConstraint(*keys) for keys in unique),
    )


identities = table("identities", "capability")
deleted = table("deleted_tickets", "actor", "created")
tickets = table("tickets", "description", "author", "created")
runs = table("runs", "ticket", "state", "scope", "snapshot", "created")
candidates = table("candidates", "baseline", "digest", "revision", "diff", "proof", "status")
results = table("test_results", "run", "position", "data", unique=[("run", "position")])
artifacts = sa.Table(
    "artifacts",
    metadata,
    sa.Column("id", sa.String, primary_key=True),
    sa.Column("run", sa.String, nullable=False),
    sa.Column("digest", sa.String, nullable=False),
    sa.Column("body", sa.LargeBinary, nullable=False),
    sa.UniqueConstraint("run", "digest"),
)
decisions = table("decisions", "actor", "decision", "binding", "created", "comment")
releases = table(
    "releases",
    "run",
    "state",
    "actor",
    "previous",
    "candidate",
    "created",
    "detail",
    unique=[("run",)],
)
live = table("live", "revision", "run")
feed = sa.Table(
    "activity",
    metadata,
    sa.Column("id", sa.Integer, primary_key=True),
    *(
        sa.Column(field, sa.String, nullable=False)
        for field in ("topic", "kind", "state", "detail", "created")
    ),
    sa.Column("terminal", sa.Boolean, nullable=False),
    sqlite_autoincrement=True,
)
sa.Index("activity_topic", feed.c.topic, feed.c.id)
audit = table("audit", "actor", "action", "subject", "created")


# Conversation data stays separate from agent snapshots and activity streams.
customers = table("mercury_customers", "name", "salt", "password_hash", unique=[("name",)])
sessions = table("mercury_sessions", "customer", "expires")
threads = table("mercury_threads", "customer", "kind", "subject", "status", "updated")
messages = sa.Table(
    "mercury_messages",
    metadata,
    sa.Column("id", sa.Integer, primary_key=True),
    *(
        sa.Column(name, sa.String, nullable=False)
        for name in ("ticket", "sender", "body", "created", "type")
    ),
    sqlite_autoincrement=True,
)
sa.Index("messages_ticket", messages.c.ticket, messages.c.id)


def now():
    return datetime.now(UTC).isoformat()


def uid():
    return uuid4().hex


@contextmanager
def write(db):
    with mutex, db.begin() as conn:
        conn.exec_driver_sql("BEGIN IMMEDIATE")
        yield conn


def row(conn, target, key):
    return conn.execute(sa.select(target).where(target.c.id == key)).mappings().first()


def log(conn, actor, action, subject):
    conn.execute(
        audit.insert().values(id=uid(), actor=actor, action=action, subject=subject, created=now())
    )


def emit(conn, topic, kind, state, detail="", terminal=False):
    conn.execute(
        feed.insert().values(
            topic=topic, kind=kind, state=state, detail=detail, terminal=terminal, created=now()
        )
    )


def create(conn, description, author, key=None, stage="triaging"):
    key = key or uid()
    stamp = now()
    conn.execute(
        tickets.insert().values(id=key, description=description, author=author, created=stamp)
    )
    conn.execute(
        runs.insert().values(
            id=key, ticket=key, state=stage, scope="", snapshot="{}", created=stamp
        )
    )
    emit(conn, key, "state", stage, terminal=stage != "triaging")
    log(conn, author, "ticket_created", key)
    return key


def transition(conn, key, state, actor="system", terminal=False, **changes):
    conn.execute(runs.update().where(runs.c.id == key).values(state=state, **changes))
    emit(conn, key, "state", state, terminal=terminal)
    log(conn, actor, state, key)


def migrate(db):
    if db.dialect.name != "sqlite":
        raise RuntimeError("SQLite required")
    with write(db) as conn:
        version = conn.exec_driver_sql("PRAGMA user_version").scalar()
        if version > 3:
            raise RuntimeError("newer database")
        if version == 0:
            metadata.create_all(conn)
            conn.execute(
                identities.insert(),
                [dict(id=user, capability=user) for user in ["support", "engineer"]],
            )
            if sa.inspect(conn).has_table("investigations"):
                for payload in conn.exec_driver_sql("SELECT payload FROM investigations").scalars():
                    case = Investigation.model_validate_json(payload)
                    create(conn, clean(case.ticket.description), "support", case.id, case.state)
            conn.exec_driver_sql("PRAGMA user_version=1")
        if version < 2:
            metadata.create_all(conn)
            conn.exec_driver_sql("PRAGMA user_version=2")
        if version < 3:
            deleted.create(conn, checkfirst=True)
            conn.exec_driver_sql("PRAGMA user_version=3")
        for item in (
            conn.execute(
                sa.select(runs).where(runs.c.state.in_(["queued", "running", "cancelling"]))
            )
            .mappings()
            .all()
        ):
            transition(conn, item["id"], "interrupted", terminal=True)
        for item in (
            conn.execute(sa.select(releases).where(releases.c.state == "releasing"))
            .mappings()
            .all()
        ):
            conn.execute(
                releases.update()
                .where(releases.c.id == item.id)
                .values(state="interrupted", detail="Previous durable revision retained")
            )
            emit(conn, item.id, "state", "interrupted", terminal=True)
            transition(conn, item.run, "release_interrupted", terminal=True)
            log(conn, "system", "release_interrupted", item.id)
