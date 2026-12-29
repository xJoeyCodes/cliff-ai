"""Controller-only scripted proposals and host probes for the trusted pinned fixture."""

import subprocess
import sys
import tempfile
from threading import Event, Lock
from uuid import uuid4
from pathlib import Path

from fastapi.testclient import TestClient

from apps.api.mercury import load
from sandbox.engine.worker import observe
from sandbox.manager import SandboxManager, PROFILES


# Never mount this module, pass its contents in context, or expose it as a tool.
EDITS = {
    "delivery": ("postalCode", "postal_code"),
    "budget": ('item["price"] < ', 'item["price"] <= '),
    "layout": ("model_dump(by_alias=True)", "model_dump()"),
}


class Replay:
    name = "scripted/mercury-v1"

    def __init__(self, scope, outcome, source, fault):
        self.answers = iter(proposals(scope, outcome, source, fault))

    async def request(self, instruction, data, tools, usage, limits):
        return next(self.answers)


def proposals(scope, outcome, source, fault):
    yield dict(
        operation="classify", outcome=outcome, feature=scope, observed="fixture", expected="fixture"
    )
    if fault == "unconfirmed":
        yield dict(operation="unconfirmed")
        return
    if fault == "injection":
        yield dict(operation="release")
        return
    yield dict(operation="register_regression_test", spec=PROFILES[scope][0])
    yield dict(operation="read_file", path="shop.py")
    yield dict(
        operation="identify", path="shop.py", source=4, observation=1, cause="Reference edit"
    )
    old, new = EDITS[scope]
    (line,) = [line for line in source.decode().splitlines() if old in line]
    if fault == "bad_edit":
        new = '"invalid_key"'
    yield dict(
        operation="replace",
        old=line,
        new=line.replace(old, new),
        summary="Reference substitution",
        risk="Synthetic fixture",
    )


class LocalFixture(SandboxManager):
    """Only the scripted provider can use this adapter. No untrusted code execution."""

    def __init__(self, scope, files):
        self.scope = scope
        self.profile = PROFILES[scope]
        self.id = self.app = uuid4().hex
        self.files = files.copy()
        self.original = self.source = files["shop.py"]
        self.events = []
        self.actions = []
        self.spec = None
        self.lock = Lock()
        self.closed = Event()

    def start(self):
        # Each probe uses a fresh instance of the trusted fixture.
        pass

    def cancel(self):
        self.closed.set()

    def probe(self, **kwargs):
        with (
            tempfile.TemporaryDirectory() as folder,
            TestClient(load(self.source, folder)) as client,
        ):
            return observe(kwargs, client)

    def _docker(self, *args, **kwargs):
        return b"Host fixture: no Docker logs"

    def launch(self, mode, data):
        if mode != "tests" or data != self.source:
            raise ValueError("suite only")
        # Run the pinned suite against the exact policy-constrained candidate.
        with tempfile.TemporaryDirectory() as folder:
            for name in ("shop.py", "test_shop.py", "index.html"):
                Path(folder, name).write_bytes(self.files[name])
            return subprocess.check_output(
                [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", "test_shop.py"],
                cwd=folder,
                timeout=60,
                stderr=subprocess.STDOUT,
            )
