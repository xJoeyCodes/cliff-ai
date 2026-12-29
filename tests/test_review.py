"""Controller-owned fixtures. Never import these from the agent or application."""

import json

import sqlalchemy as sa
import pytest

from apps.api import store as db, review, execution
from apps.api.investigator.graph import Case, Ticket
from sandbox.manager import Invocation, PROFILES
from sandbox.policy import digest, delta


def passing(ticket, scope="delivery"):
    before = review.fixture()["shop.py"]
    after = before.replace(b'"postalCode"', b'"postal_code"')
    spec, failing, expected = PROFILES[scope]
    case = Case(
        ticket=ticket,
        scope=scope,
        model="controller-integration-fixture",
        simulated=False,
        stage="awaiting_engineer_review",
        report={"eligible": True},
        diff=delta(before, after),
        candidate=digest(after),
        sandbox_ids=["sandbox-one"],
        frozen=spec,
        reproduction=[0],
        validation=[1, 2],
    )
    for op, source, code, value in [
        ("register_regression_test", before, 1, dict(spec=spec, observed=failing, passed=False)),
        ("run_regression_test", after, 0, dict(spec=spec, observed=expected, passed=True)),
        ("run_existing_tests", after, 0, "2 passed (fixture)"),
    ]:
        case.evidence.append(
            Invocation(
                investigation_id=case.sandbox_ids[-1],
                operation=op,
                candidate=digest(source),
                timestamp=1,
                exit_code=code,
                classification="assertion_failed" if code else "ok",
                output=json.dumps(value),
                artifacts={},
            )
        )
    return case


def test_proof():
    engine = sa.create_engine("sqlite://")
    db.migrate(engine)
    case = passing(Ticket(description="checkout"))
    with db.write(engine) as conn:
        key = db.create(conn, case.ticket.description, "support")
        db.transition(conn, key, case.stage, scope=case.scope)
        execution.Recorder(engine, key, __import__("threading").Event()).save(conn, case)
        conn.execute(
            db.candidates.insert().values(
                id=key,
                baseline=case.baseline,
                digest=digest(case.diff.encode()),
                revision=case.candidate,
                diff=case.diff,
                proof=execution.proof(case),
                status="pending",
            )
        )
        expected = review.binding(db.row(conn, db.candidates, key))
        loaded = Case.model_validate_json(db.row(conn, db.runs, key).snapshot)
        assert execution.proof(loaded) == expected.proof, [
            (k, v, loaded.model_dump()[k])
            for k, v in case.model_dump().items()
            if execution.canonical(v) != execution.canonical(loaded.model_dump()[k])
        ]
        assert dict(execution.records(loaded)) == execution.checks(conn, key)
        assert digest(review.verified(conn, key, expected)) == case.candidate
        # An unreferenced corrupt image must invalidate the record, even when
        # the submitted proof and every other evidence digest still agree.
        conn.execute(
            db.artifacts.insert().values(id="a" * 32, run=key, digest="0" * 64, body=b"tampered")
        )
        with pytest.raises(review.Denied):
            review.verified(conn, key, expected)
        conn.execute(db.artifacts.delete())
        assert digest(review.verified(conn, key, expected)) == case.candidate
        conn.execute(db.results.delete())
        with pytest.raises(review.Denied):
            review.verified(conn, key, expected)
