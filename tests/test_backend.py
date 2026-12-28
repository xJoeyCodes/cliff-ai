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
