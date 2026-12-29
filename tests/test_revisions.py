"""Exercise the real gate and worker with a deterministic stand-in for Docker."""

import json

from apps.api import review, revisions
from sandbox.policy import apply, digest
from test_backend import ENGINEER, SUPPORT, candidate, client, wait  # noqa: F401
from test_review import passing
from packages.contracts.models import Ticket


class Box:
    id = "engineer-test-box"
    runs = []

    def __init__(self, scope):
        self.scope = scope
        self.original = review.fixture()["shop.py"]
        self.case = passing(Ticket(description="test replay"))
        self.calls = []
        self.runs.append(self.calls)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.calls.append("closed")

    def invoke(self, operation, **options):
        self.calls.append(operation)
        before, after, suite = self.case.evidence
        if operation == before.operation:
            assert options == {"spec": self.case.frozen}
            result = before
        elif operation == "apply_patch":
            self.patch = options["patch"]
            self.revision = digest(apply(self.original, self.patch, self.scope))
            result = after.model_copy(update={"operation": operation, "candidate": self.revision})
        elif operation == "inspect_diff":
            info = {"diff": self.patch, "digest": digest(self.patch.encode())}
            result = after.model_copy(
                update={
                    "operation": operation,
                    "candidate": self.revision,
                    "output": json.dumps(info),
                }
            )
        elif operation == after.operation:
            result = after
            if self.revision != after.candidate:
                result = before.model_copy(
                    update={"operation": operation, "candidate": self.revision}
                )
        else:
            assert operation == suite.operation
            result = suite.model_copy(update={"candidate": self.revision})
        return result.model_copy(update={"investigation_id": self.id})


def test_revision(client, monkeypatch):  # noqa: F811
    path, change = candidate(client, monkeypatch)
    monkeypatch.setattr(revisions, "SandboxManager", Box)
    view = path + "/workspace"
    post = path + "/revisions"
    assert client.get(view, headers=SUPPORT).status_code == 403
    data = client.get(view, headers=ENGINEER).json()
    line = data["source"].splitlines()[data["position"]]
    body = dict(**change, line=line)
    assert client.post(post, headers=SUPPORT, json=body).status_code == 403
    assert (
        client.post(post, headers=ENGINEER, json=dict(body, path="../test_shop.py")).status_code
        == 422
    )
    assert client.post(post, headers=ENGINEER, json=dict(body, line="import os")).status_code == 422
    assert client.post(post, headers=ENGINEER, json=dict(body, proof="stale")).status_code == 409
    # Change one field within the permitted grammar, then correct it in a fresh run.
    broken = line.replace('"postal_code"', '"another_field"')
    assert broken != line
    answer = client.post(post, headers=ENGINEER, json=dict(body, line=broken))
    assert answer.status_code == 202, answer.text
    key = answer.json()["id"]
    wait(client, key, "repair_validation_failed")
    assert Box.runs[-1][-1] == "closed"
    assert client.post(post, headers=ENGINEER, json=body).status_code == 409
    old = dict(change, decision="approve")
    assert client.post(path + "/review", headers=ENGINEER, json=old).status_code == 409
    child = "/investigations/" + key
    change2 = client.get(child + "/diff", headers=ENGINEER).json()
    bound = {k: change2[k] for k in change}
    assert (
        client.post(
            child + "/review", headers=ENGINEER, json=dict(bound, decision="approve")
        ).status_code
        == 409
    )
    fixed = client.post(child + "/revisions", headers=ENGINEER, json=dict(bound, line=line))
    assert fixed.status_code == 202, fixed.text
    final = fixed.json()["id"]
    wait(client, final, "awaiting_engineer_review")
    url = "/investigations/" + final
    record = client.get(url + "/review", headers=ENGINEER).json()
    assert record["verified"] and record["decision"] is None
    assert record["change"]["proof"] != change["proof"]
    assert client.post(url + "/review", headers=ENGINEER, json=old).status_code == 409
    assert client.post(url + "/releases", headers=ENGINEER, json=change).status_code == 409


def test_reviewed_candidate_cannot_be_forked(client, monkeypatch):  # noqa: F811
    from test_backend import approve

    path, change = candidate(client, monkeypatch)
    data = client.get(path + "/workspace", headers=ENGINEER).json()
    body = dict(**change, line=data["source"].splitlines()[data["position"]])
    approve(client, path, change)
    assert client.post(path + "/revisions", headers=ENGINEER, json=body).status_code == 409
    assert client.get(path, headers=ENGINEER).json()["state"] == "approved"
