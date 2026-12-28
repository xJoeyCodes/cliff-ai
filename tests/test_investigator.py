import asyncio
from threading import Lock, Event
import pytest
from apps.api.investigator.graph import Engine, Ticket, Limits
from sandbox.manager import SandboxManager, PROFILES
from sandbox.policy import delta


class Script:
    name = "scripted-test"

    def __init__(self, *answers):
        self.answers = iter(answers)

    async def request(self, instruction, data, tools, usage, limits):
        usage.tokens += 10
        usage.unmetered -= 1
        return next(self.answers)


OLD = '    {"id": "studio", "postalCode": "2000"},'


class Fixture(SandboxManager):
    def __init__(self, scope):
        self.scope = scope
        self.profile = PROFILES[scope]
        self.id = self.app = "test"
        self.original = self.source = (OLD + "\n").encode()
        self.files = {"shop.py": self.source}
        self.events = []
        self.actions = []
        self.spec = None
        self.lock = Lock()
        self.closed = Event()

    def start(self):
        pass

    def cancel(self):
        self.closed.set()

    def probe(self, **kwargs):
        return self.profile[2 if b"postal_code" in self.source else 1]

    def _docker(self, *args, **kwargs):
        return b"fixture log"

    def launch(self, *args):
        return b"fixture suite"


def intake(value="gathering_context"):
    return dict(
        operation="classify",
        outcome=value,
        feature="checkout",
        observed="blocked",
        expected="accepted",
    )


def scenario(key="postal_code"):
    return [
        intake(),
        dict(operation="register_regression_test", spec=PROFILES["delivery"][0]),
        dict(operation="read_file", path="shop.py"),
        dict(
            operation="identify",
            source=4,
            observation=1,
            path="shop.py",
            cause="Inconsistent naming",
        ),
        dict(
            operation="replace",
            old=OLD,
            new=OLD.replace("postalCode", key),
            summary="Align fields",
            risk="Fixture only",
        ),
    ]


def execute(*answers, limits=Limits(attempts=1), cancel=False):
    engine = Engine(Script(*answers), "delivery", limits, Fixture)
    if cancel:
        engine.cancel()
    return asyncio.run(engine.run(Ticket(description="checkout rejects saved address")))


def test_simulation():
    case = execute(*scenario())
    assert case.stage == "awaiting_engineer_review", case.model_dump()
    assert case.simulated and not case.report["eligible"]
    assert len(case.validation) == 2
    assert case.diff == delta(
        (OLD + "\n").encode(), (OLD.replace("postalCode", "postal_code") + "\n").encode()
    )


@pytest.mark.parametrize("decision", ["needs_more_information", "not_a_software_defect"])
def test_stop(decision):
    case = execute(intake(decision))
    assert case.stage == decision and not case.sandbox_ids


def test_failures():
    assert execute({}).failure == "policy_denied"
    assert execute({"operation": "classify"}).failure == "invalid_output"
    assert execute(intake(), {"operation": "unconfirmed"}).stage == "unable_to_reproduce"
    assert execute(intake(), {"operation": "apply_patch"}).failure == "policy_denied"
    assert execute(intake(), limits=Limits(requests=1)).failure == "model_budget"
    assert execute(cancel=True).failure == "cancelled"
    assert execute(*scenario("other")).stage == "repair_validation_failed"


def test_bundle_and_cleanup(monkeypatch):
    import tempfile
    from pathlib import Path
    import json
    from apps.api.investigator.bundle import Bundle

    monkeypatch.setenv("GEMINI_API_KEY", "hidden-test-string")
    with tempfile.TemporaryDirectory(dir=".") as folder:
        sink = Bundle(Path(folder) / "case")
        engine = Engine(Script(*scenario()), "delivery", factory=Fixture, sink=sink)
        case = asyncio.run(engine.run(Ticket(description="Checkout failed hidden-test-string")))
        report = (sink.folder / "report.json").read_text()
        assert "hidden-test-string" not in report
        assert json.loads(report)["execution"] == "simulation"
        assert engine.box.closed.is_set()
        assert case.validation


def test_tool_cap():
    case = execute(*scenario(), limits=Limits(calls=1))
    assert case.failure == "tool_budget"
    assert case.usage.calls == 1


def test_failed_then_fresh_attempt():
    second = scenario()[1:]
    second[2].update(source=12, observation=9)
    case = execute(*scenario("other"), *second, limits=Limits(attempts=2))
    assert case.usage.attempts == 2
    assert case.stage == "awaiting_engineer_review", case.failure
    assert [case.evidence[i].exit_code for i in case.validation] == [1, 0, 0]


def test_invalid_evidence_reference():
    script = scenario()
    script[3]["source"] = 0
    assert execute(*script).failure == "unsupported_claim"


def test_timeout_and_live_cancel():
    class Slow(Script):
        async def request(self, *args):
            await asyncio.sleep(5)

    async def attempt(cancel):
        engine = Engine(Slow(), "delivery", Limits(seconds=1), Fixture)
        if cancel:
            asyncio.get_running_loop().call_later(0.05, engine.cancel)
        return await engine.run(Ticket(description="test"))

    assert asyncio.run(attempt(True)).failure == "cancelled"
    assert asyncio.run(attempt(False)).failure == "deadline"
