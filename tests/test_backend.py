import asyncio
from threading import Event
from time import monotonic, sleep

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool

from apps.api import main, execution
from apps.api.investigator.graph import Case

SUPPORT = {"Authorization": "Bearer support-local-unit-000"}
ENGINEER = {"Authorization": "Bearer engineer-local-unit-000"}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("CLIFF_SUPPORT_TOKEN", SUPPORT["Authorization"][7:])
    monkeypatch.setenv("CLIFF_ENGINEER_TOKEN", ENGINEER["Authorization"][7:])
    monkeypatch.setattr(
        main,
        "engine",
        sa.create_engine(
            "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
        ),
    )
    with TestClient(main.app) as api:
        yield api


def wait(client, key, stage):
    deadline = monotonic() + 10
    while monotonic() < deadline:
        result = client.get("/investigations/" + key, headers=ENGINEER).json()
        if result["state"] == stage:
            return
        sleep(0.05)
    pytest.fail(str(result))


def intake(client):
    result = client.post("/tickets", json={"description": "I cannot check out"})
    assert result.status_code == 201
    return result.json()["id"]


class Held:
    def __init__(self, scope, sink):
        self.stop = Event()
        self.scope = scope
        self.sink = sink

    async def run(self, ticket):
        case = Case(ticket=ticket, scope=self.scope, model="script", simulated=True)
        self.sink(case)
        await asyncio.to_thread(self.stop.wait, 6)
        return case

    def cancel(self):
        self.stop.set()


def test_stream_and_cancel(client, monkeypatch):
    monkeypatch.setattr(execution, "factory", Held)
    key = intake(client)
    root = "/investigations/" + key
    assert client.get("/tickets").status_code == 401
    assert (
        client.get("/tickets/" + key, headers=SUPPORT).json()["description"] == "I cannot check out"
    )
    url = "/tickets/" + key + "/investigations"
    assert client.post(url, headers=SUPPORT, json={"scope": "delivery"}).status_code == 403
    assert (
        client.post(url, headers=ENGINEER, json={"scope": "delivery", "approved": True}).status_code
        == 422
    )
    assert client.post(url, headers=ENGINEER, json={"scope": "delivery"}).status_code == 202
    wait(client, key, "running")
    stream = main.events(key).body_iterator
    first = asyncio.run(anext(stream))
    assert "triaging" in first
    cursor = first.splitlines()[0].split(": ")[1]
    assert client.post(root + "/cancel", headers=ENGINEER).status_code == 202
    wait(client, key, "cancelled")
    assert client.post(root + "/cancel", headers=ENGINEER).status_code == 409
    replay = client.get(root + "/events", headers={**SUPPORT, "Last-Event-ID": cursor})
    assert "triaging" not in replay.text
    ids = [int(line[4:]) for line in replay.text.splitlines() if line.startswith("id: ")]
    assert ids == sorted(set(ids)) and len(ids) == 4
    assert "cancelled" in replay.text
    assert (
        client.get(root + "/events", headers={**SUPPORT, "Last-Event-ID": str(ids[-1])}).status_code
        == 204
    )
    assert client.get(root + "/evidence", headers=SUPPORT).status_code == 403
    assert client.get(root + "/tests", headers=ENGINEER).json() == []
    assert client.get("/audit", headers=ENGINEER).status_code == 200


class Complete:
    def __init__(self, scope, sink):
        self.scope = scope
        self.sink = sink

    async def run(self, ticket):
        from test_review import passing

        case = passing(ticket, self.scope)
        self.sink(case)
        return case


def candidate(client, monkeypatch):
    monkeypatch.setattr(execution, "factory", Complete)
    key = intake(client)
    response = client.post(
        "/tickets/" + key + "/investigations", json={"scope": "delivery"}, headers=ENGINEER
    )
    assert response.status_code == 202, response.text
    wait(client, key, "awaiting_engineer_review")
    path = "/investigations/" + key
    report = client.get(path + "/review", headers=ENGINEER)
    assert report.status_code == 200, report.text
    assert report.json()["verified"]
    assert len(client.get(path + "/tests", headers=ENGINEER).json()) == 3
    assert len(client.get(path + "/evidence", headers=ENGINEER).json()["tools"]) == 3
    change = client.get(path + "/diff", headers=ENGINEER).json()
    return path, {k: change[k] for k in ("baseline", "revision", "digest", "proof")}


def approve(client, path, change):
    answer = client.post(
        path + "/review", headers=ENGINEER, json=dict(**change, decision="approve")
    )
    assert answer.status_code == 201, answer.text
    assert answer.json()["actor"] == "engineer"


def test_release(client, monkeypatch):
    from apps.api import mercury

    path, change = candidate(client, monkeypatch)
    request = path + "/releases"
    assert client.post(request, headers=SUPPORT, json=change).status_code == 403
    assert client.post(request, headers=ENGINEER, json=change).status_code == 409
    approve(client, path, change)
    assert (
        client.post(
            path + "/review", headers=ENGINEER, json=dict(**change, decision="approve")
        ).status_code
        == 409
    )
    result = client.post(request, headers=ENGINEER, json=change)
    assert result.status_code == 202, result.text
    url = "/releases/" + result.json()["id"]
    stream = client.get(url + "/events", headers=ENGINEER)
    assert "verified" in stream.text, stream.text
    assert client.get(url, headers=ENGINEER).json()["state"] == "verified"
    assert client.post(request, headers=ENGINEER, json=change).status_code == 409
    with TestClient(main.app.state.live) as shop:
        assert shop.get("/_revision").json()["revision"] == change["revision"]
    restored = mercury.Live(main.engine)
    try:
        restored.ready()
        assert restored.revision == change["revision"]
    finally:
        restored.close()


def test_recovery(client, monkeypatch):
    from apps.api import mercury

    path, change = candidate(client, monkeypatch)
    approve(client, path, change)

    def fail(*args):
        raise RuntimeError("fault")

    monkeypatch.setattr(mercury, "regression", fail)
    result = client.post(path + "/releases", headers=ENGINEER, json=change)
    url = "/releases/" + result.json()["id"]
    assert "rolled_back" in client.get(url + "/events", headers=ENGINEER).text
    assert main.app.state.live.revision != change["revision"]


def test_tamper(client, monkeypatch):
    from apps.api import store as db

    path, change = candidate(client, monkeypatch)
    assert (
        client.post(
            path + "/review", headers=SUPPORT, json=dict(**change, decision="approve")
        ).status_code
        == 403
    )
    assert (
        client.post(
            path + "/review",
            headers=ENGINEER,
            json=dict(**change, decision="approve", actor="engineer"),
        ).status_code
        == 422
    )
    approve(client, path, change)
    with db.write(main.engine) as conn:
        conn.execute(db.results.delete())
    assert client.post(path + "/releases", headers=ENGINEER, json=change).status_code == 409


def test_stale_and_concurrent(client, monkeypatch):
    from apps.api import mercury

    first, a = candidate(client, monkeypatch)
    second, b = candidate(client, monkeypatch)
    approve(client, first, a)
    approve(client, second, b)
    original = mercury.promote
    pause = Event()

    def slow(*args):
        pause.wait(10)
        original(*args)

    monkeypatch.setattr(mercury, "promote", slow)
    try:
        response = client.post(first + "/releases", headers=ENGINEER, json=a)
        assert response.status_code == 202
        assert client.post(second + "/releases", headers=ENGINEER, json=b).status_code == 409
    finally:
        pause.set()
    stream = client.get("/releases/" + response.json()["id"] + "/events", headers=ENGINEER)
    assert "verified" in stream.text, stream.text
    assert client.get(second, headers=ENGINEER).json()["state"] == "approval_invalidated"
    assert client.post(second + "/releases", headers=ENGINEER, json=b).status_code == 409


def test_redaction_and_denial(client, monkeypatch):
    from apps.api import store as db

    secret = ENGINEER["Authorization"][7:]
    response = client.post(
        "/tickets", headers=SUPPORT, json={"description": "login broken " + secret}
    )
    assert secret not in response.text
    item = client.get("/tickets/" + response.json()["id"], headers=SUPPORT).json()
    assert item["author"] == "support" and secret not in str(item)
    path, change = candidate(client, monkeypatch)
    with db.write(main.engine) as conn:
        conn.execute(db.candidates.update().values(diff="edited"))
    assert (
        client.post(
            path + "/review", headers=ENGINEER, json=dict(**change, decision="approve")
        ).status_code
        == 409
    )
    rejected = client.post(
        path + "/review", headers=ENGINEER, json=dict(**change, decision="reject", comment="unsafe")
    )
    assert rejected.status_code == 201
    assert client.post(path + "/releases", headers=ENGINEER, json=change).status_code == 409


def test_untrusted_result(client, monkeypatch):
    from apps.api import store as db
    from apps.api.review import binding

    path, change = candidate(client, monkeypatch)
    key = path.split("/")[-1]
    with db.write(main.engine) as conn:
        record = main.snapshot(conn, key)
        record.simulated = True
        conn.execute(
            db.runs.update().where(db.runs.c.id == key).values(snapshot=record.model_dump_json())
        )
        conn.execute(
            db.candidates.update()
            .where(db.candidates.c.id == key)
            .values(proof=execution.proof(record))
        )
        change = binding(db.row(conn, db.candidates, key)).model_dump()
    assert (
        client.post(
            path + "/review", headers=ENGINEER, json=dict(**change, decision="approve")
        ).status_code
        == 409
    )
