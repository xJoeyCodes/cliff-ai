import asyncio

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from apps.api import main
from apps.api.triage import build_graph
from packages.contracts.models import Ticket, Triage


def test_intake(monkeypatch):
    database = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    monkeypatch.setattr(main, "engine", database)
    with TestClient(main.app) as client:
        assert client.get("/health").json() == {"status": "ok"}
        assert client.post("/tickets", json={"description": " "}).status_code == 422
        response = client.post("/tickets", json={"description": "Payment fails"})
        assert response.status_code == 201
        case_id = response.json()["id"]
        assert main.read_case(case_id).state == "triaging"
        assert client.get("/investigations/missing/events").status_code == 404
        stream = main.events(case_id).body_iterator
        assert "event: state" in asyncio.run(anext(stream))


def test_graph():
    class Fake:
        async def classify(self, ticket):
            return Triage(outcome="needs_more_information")

    result = asyncio.run(build_graph(Fake()).ainvoke({"ticket": Ticket(description="broken")}))
    assert result["proposal"].outcome == "needs_more_information"
