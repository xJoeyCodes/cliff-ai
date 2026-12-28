import sqlalchemy as sa
from apps.api import store as db
from packages.contracts.models import Investigation, Ticket


def test_import_and_restart():
    engine = sa.create_engine("sqlite://")
    legacy = Investigation(id="a" * 32, ticket=Ticket(description="test"), state="triaging")
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TABLE investigations (id TEXT PRIMARY KEY, payload TEXT)")
        conn.exec_driver_sql(
            "INSERT INTO investigations VALUES (?,?)", (legacy.id, legacy.model_dump_json())
        )
    db.migrate(engine)
    with db.write(engine) as conn:
        assert db.row(conn, db.tickets, legacy.id).description == "test"
        db.transition(conn, legacy.id, "running")
    db.migrate(engine)
    db.migrate(engine)
    with engine.connect() as conn:
        assert db.row(conn, db.runs, legacy.id).state == "interrupted"
        assert conn.execute(sa.select(db.feed.c.id).order_by(db.feed.c.id)).scalars().all() == [
            1,
            2,
            3,
        ]
