from datetime import datetime, timezone
from hashlib import sha256

from apps.api.gate import eligible
from packages.contracts.models import (
    Approval,
    Change,
    Evidence,
    Investigation,
    Patch,
    TestResult as Result,
    Ticket,
)


def test_exact_approval():
    change = Change(digest=sha256(b"edit").hexdigest(), baseline="a", candidate="b")
    case = Investigation(id="1", ticket=Ticket(description="bug"), state="awaiting_engineer_review")
    patch = Patch(change=change, diff="edit")
    approval = Approval(
        engineer="sam", change=change, decision="approved", at=datetime.now(timezone.utc)
    )
    evidence = Evidence(investigation_id="1", artifact="log", summary="ok")
    checks = [
        Result(change=change, suite=suite, passed=True, evidence=evidence)
        for suite in ("reproducer", "regression")
    ]
    assert eligible(case, patch, checks, approval, "a")
    assert not eligible(case, patch, checks[:1], approval, "a")
    assert not eligible(case, patch, checks, approval, "c")
    assert not eligible(case, Patch(change=change, diff="other"), checks, approval, "a")
    for field in ("digest", "baseline", "candidate"):
        stale = change.model_copy(update={field: "0" * 64})
        assert not eligible(case, patch, checks, approval.model_copy(update={"change": stale}), "a")
