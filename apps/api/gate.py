from hashlib import sha256

from packages.contracts.models import Approval, Investigation, Patch, TestResult


def eligible(
    investigation: Investigation,
    patch: Patch,
    checks: list[TestResult],
    approval: Approval,
    current_revision: str,
) -> bool:
    """Inputs must come from trusted backend records in one release transaction."""
    change = patch.change
    return (
        investigation.state == "awaiting_engineer_review"
        and change.baseline == current_revision
        and change.candidate != current_revision
        and sha256(patch.diff.encode()).hexdigest() == change.digest
        and approval.change == change
        and approval.decision == "approved"
        and {check.suite for check in checks} == {"reproducer", "regression"}
        and all(
            check.passed
            and check.change == change
            and check.evidence.investigation_id == investigation.id
            for check in checks
        )
    )
