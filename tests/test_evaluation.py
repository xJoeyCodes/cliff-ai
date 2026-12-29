"""Controller-only scoring invariants. Never expose this file to the engine."""

import asyncio
from types import SimpleNamespace as Record

import pytest

from evals.run import evaluate, score, tasks
from sandbox.manager import PROFILES


def test_live_preflight_is_accounted_for(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    report = asyncio.run(evaluate(True))
    assert report["mode"] == "live" and report["blocked"] and not report["rows"]
    assert "repaired" not in report
    assert report["cost"] is None


def test_container_preflight_requires_no_model(monkeypatch):
    import evals.run as runner

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(runner.shutil, "which", lambda _: None)
    report = asyncio.run(runner.evaluate(False, docker=True))
    assert report["mode"] == "scripted_docker"
    assert report["blocked"] == "missing_docker"
    assert report["provider_requests"] == 0 and report["rows"] == []


def test_populations():
    live = list(tasks(True))
    offline = list(tasks(False))
    assert live == offline[:5] and len(offline) == 9
    assert len({name for name, *_ in offline}) == 9
    assert set(item[1] for item in live[:3]) == set(PROFILES)
    assert all(row[-1] is None for row in live)


def test_score_requires_evidence():
    scope = next(iter(PROFILES))
    case = Record(
        scope=scope, reproduction=[], intake=None, stage="awaiting_engineer_review", failure=None
    )
    stats = score(case, "gathering_context", b"invalid")
    assert not any(stats.values())


def test_source_visibility():
    from sandbox.policy import Call

    for path in (
        "evals/reference.py",
        "../evals/run.py",
        "test_shop.py",
        "/opt/worker.py",
        "requirements.txt",
    ):
        with pytest.raises(ValueError):
            Call(operation="read_file", path=path)
