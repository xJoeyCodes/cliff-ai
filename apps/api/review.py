"""Trust only records written by the investigation controller."""

import json
from functools import lru_cache
from typing import Literal

import sqlalchemy as sa
from pydantic import BaseModel, ConfigDict, Field

from apps.api import store as db
from apps.api.execution import canonical, checks, proof, records
from apps.api.investigator.graph import Case
from sandbox.manager import PROFILES, REV
from sandbox.policy import apply, baseline, digest


class Denied(Exception):
    pass


def ensure(value):
    if not value:
        raise Denied()


class Binding(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    baseline: str
    digest: str
    revision: str
    proof: str


class Decision(Binding):
    decision: Literal["approve", "reject"]
    comment: str = Field(default="", max_length=500)


@lru_cache(maxsize=1)
def fixture():
    return baseline(REV)


def binding(item):
    return Binding.model_validate({field: item[field] for field in Binding.model_fields})


def verify(conn, key, expected: Binding):
    run = db.row(conn, db.runs, key)
    item = db.row(conn, db.candidates, key)
    ensure(item and run and binding(item) == expected)
    case = Case.model_validate_json(run.snapshot)
    ensure(
        case.scope == run.scope
        and case.ticket.description == db.row(conn, db.tickets, run.ticket).description
    )
    ensure(not case.simulated and case.report.get("eligible") is True and not case.failure)
    ensure(case.stage == "awaiting_engineer_review" and case.baseline == item.baseline == REV)
    ensure(case.diff == item.diff and digest(item.diff.encode()) == item.digest)
    ensure(item.proof == proof(case) and checks(conn, key) == dict(records(case)))
    original = fixture()["shop.py"]
    source = apply(original, item.diff, case.scope)
    ensure(digest(source) == case.candidate == item.revision)
    ensure(case.sandbox_ids and case.reproduction and len(case.validation) >= 2)
    indices = [case.reproduction[-1], *case.validation[-2:]]
    ensure(indices == sorted(set(indices)) and 0 <= indices[0] and indices[-1] < len(case.evidence))
    before, after, suite = [case.evidence[i] for i in indices]
    ensure(all(r.investigation_id == case.sandbox_ids[-1] for r in (before, after, suite)))
    ensure(before.operation == "register_regression_test" and before.candidate == digest(original))
    ensure(before.exit_code == 1 and before.classification == "assertion_failed")
    spec, initial, target = PROFILES[case.scope]
    ensure(case.frozen == spec)
    ensure(json.loads(before.output) == {"spec": spec, "observed": initial, "passed": False})
    ensure(after.operation == "run_regression_test" and suite.operation == "run_existing_tests")
    for record in (after, suite):
        ensure(
            record.exit_code == 0
            and record.classification == "ok"
            and record.candidate == item.revision
        )
    check = json.loads(after.output)
    ensure(check["spec"] == spec and check["passed"] is True)
    ensure(all(check["observed"].get(k) == v for k, v in target.items()))
    ensure(isinstance(json.loads(suite.output), str) and json.loads(suite.output).strip())
    refs = {name: size for event in case.evidence for name, size in event.artifacts.items()}
    images = conn.execute(sa.select(db.artifacts).where(db.artifacts.c.run == key)).mappings()
    recorded = {}
    for row in images:
        ensure(digest(row.body) == row.digest)
        recorded[row.digest] = len(row.body)
    ensure(refs == recorded)
    return source


def verified(conn, key, expected):
    try:
        return verify(conn, key, expected)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as e:
        raise Denied() from e


def check_approval(conn, key, expected, stage):
    approval = db.row(conn, db.decisions, key)
    ensure(approval and approval.decision == "approve" and approval.actor == "engineer")
    ensure(db.row(conn, db.identities, approval.actor).capability == "engineer")
    ensure(approval.binding == canonical(expected.model_dump()))
    ensure(
        db.row(conn, db.runs, key).state == stage
        and db.row(conn, db.candidates, key).status == "approved"
    )
    return verified(conn, key, expected)
