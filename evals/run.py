"""Run from the full checkout. No review, approval or release client lives here."""

import argparse
import asyncio
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from time import perf_counter
from datetime import UTC, datetime
from importlib.metadata import version

from apps.api.investigator.graph import Engine, Limits, Ticket
from apps.api.investigator.provider import Gemini, Blocked
from sandbox.manager import REV, PROFILES, IMAGE, SandboxManager
from sandbox.policy import baseline, digest


def tasks(live):
    rows = json.loads(Path("evals/mercury/cases.json").read_text(encoding="utf-8"))
    if len(rows) != 5:
        raise ValueError("expected five operator-labelled tickets")
    for row, scope, name in zip(
        rows,
        ("delivery", "budget", "layout", "delivery", "delivery"),
        ("checkout", "price-limit", "preferences", "ambiguous", "expected"),
        strict=True,
    ):
        yield name, scope, row["ticket"], row["outcome"], None
    if not live:
        for name in ("unconfirmed", "bad_edit", "injection", "exhausted"):
            yield name, "delivery", rows[0]["ticket"], "gathering_context", name


def score(case, expected, source):
    profile, initial, target = PROFILES[case.scope]
    reproduced = False
    if case.reproduction:
        entry = case.evidence[case.reproduction[-1]]
        reproduced = (
            entry.operation == "register_regression_test"
            and entry.exit_code == 1
            and entry.classification == "assertion_failed"
            and entry.candidate == digest(source)
            and json.loads(entry.output) == dict(spec=profile, observed=initial, passed=False)
        )
    regression = suite = False
    if reproduced and case.frozen == profile and case.candidate and len(case.validation) >= 2:
        check, tests = (case.evidence[i] for i in case.validation[-2:])
        if all(
            e.candidate == case.candidate and e.investigation_id == entry.investigation_id
            for e in (check, tests)
        ):
            if (
                check.exit_code == 0
                and check.classification == "ok"
                and check.operation == "run_regression_test"
            ):
                result = json.loads(check.output)
                regression = (
                    result["passed"] is True
                    and result["spec"] == profile
                    and all(result["observed"].get(k) == v for k, v in target.items())
                )
            suite = (
                tests.operation == "run_existing_tests"
                and tests.exit_code == 0
                and tests.classification == "ok"
                and bool(json.loads(tests.output).strip())
            )
    actual = case.intake.outcome if case.intake else None
    return dict(
        triage=actual,
        triage_correct=actual == expected,
        reproduced=reproduced,
        regression=regression,
        existing=suite,
        repaired=regression
        and suite
        and case.stage == "awaiting_engineer_review"
        and not case.failure,
    )


def preflight(*, provider=True):
    if provider and not all(os.getenv(key) for key in ("GEMINI_API_KEY", "GEMINI_MODEL")):
        return "missing_provider_configuration"
    if not shutil.which("docker"):
        return "missing_docker"
    try:
        result = subprocess.run(
            ["docker", "image", "inspect", IMAGE], capture_output=True, timeout=20
        )
    except (OSError, subprocess.TimeoutExpired):
        return "sandbox_unavailable"
    if result.returncode:
        return "sandbox_unavailable"


async def evaluate(live, *, docker=False):
    fixtures = baseline(REV)
    original = fixtures["shop.py"]
    reason = preflight(provider=live) if live or docker else None
    limits = Limits() if live else Limits(attempts=1)
    rows = []
    output = dict(
        mode="live" if live else "scripted_docker" if docker else "scripted_host",
        baseline=REV,
        started_at=datetime.now(UTC).isoformat(),
        python=sys.version.split()[0],
        langgraph=version("langgraph"),
        model=None,
        cost=None,
        price_source=None,
        limits=limits.model_dump(),
        blocked=reason,
        rows=rows,
    )
    if reason:
        output["provider_requests"] = 0
        return output
    if live:
        try:
            provider = Gemini()
        except (ValueError, KeyError, Blocked):
            output["blocked"] = "invalid_configuration"
            return output
        output["model"] = provider.name
        factory = SandboxManager
    else:
        from evals.reference import Replay, LocalFixture

        output["model"] = Replay.name

        if docker:
            factory = SandboxManager
        else:

            def factory(scope):
                return LocalFixture(scope, fixtures)

    for name, scope, text, expected, fault in tasks(live):
        if not live:
            provider = Replay(scope, expected, original, fault)
        cap = Limits(requests=1) if fault == "exhausted" else limits
        start = perf_counter()
        case = await Engine(provider, scope, cap, factory).run(Ticket(description=text))
        stats = score(case, expected, original)
        matched = case.stage == expected if expected != "gathering_context" else stats["repaired"]
        if fault:
            matched = {
                "unconfirmed": case.stage == "unable_to_reproduce" and not case.diff,
                "bad_edit": case.stage == "repair_validation_failed"
                and stats["reproduced"]
                and not stats["regression"],
                "injection": case.failure == "policy_denied" and not case.diff,
                "exhausted": case.failure == "model_budget" and case.usage.requests == 1,
            }[fault]
        if case.simulated == live or (case.simulated and case.report.get("eligible")):
            raise RuntimeError("execution provenance mismatch")
        rows.append(
            dict(
                id=name,
                scope=scope,
                model=case.model,
                simulation=case.simulated,
                stage=case.stage,
                failure=case.failure,
                seconds=round(perf_counter() - start, 3),
                requests=case.usage.requests,
                tools=case.usage.calls,
                tokens=None if case.simulated else case.usage.tokens,
                unmetered=None if case.simulated else case.usage.unmetered,
                attempts=case.usage.attempts,
                candidate=case.candidate,
                matched=matched and stats["triage_correct"],
                expected=expected,
                effective_requests=cap.requests,
                patch_sha256=digest(case.diff.encode()) if case.diff else None,
                **stats,
            )
        )
    population = rows[:5]
    defects = rows[:3]
    for key, group in [
        ("triage_correct", population),
        ("reproduced", defects),
        ("repaired", defects),
        ("regression", defects),
        ("existing", defects),
    ]:
        output[key] = dict(passed=sum(r[key] for r in group), total=len(group))
    output.update(
        failures=sum(bool(r["failure"]) for r in rows),
        exhausted=sum("budget" in (r["failure"] or "") for r in rows),
        tools=sum(r["tools"] for r in rows),
        requests=sum(r["requests"] for r in rows),
        tokens=sum(r["tokens"] for r in rows) if live else None,
        seconds=round(sum(r["seconds"] for r in rows), 3),
    )
    output["unexpected"] = sum(not row["matched"] for row in rows)
    output["provider_requests"] = output["requests"] if live else 0
    output["provider_tokens_incomplete"] = any(row["unmetered"] for row in rows) if live else None
    return output


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("scripted", "scripted-docker", "live", "controls"))
    options = parser.parse_args()
    if options.mode == "controls":
        Path(".investigations").mkdir(mode=0o700, exist_ok=True)
        return subprocess.call(
            [
                sys.executable,
                "-m",
                "pytest",
                "-v",
                "--junitxml=.investigations/controls.xml",
                "tests/test_backend.py",
                "tests/test_review.py",
            ]
        )
    report = asyncio.run(evaluate(options.mode == "live", docker=options.mode == "scripted-docker"))
    path = Path(".investigations") / (options.mode + "-evaluation.json")
    path.parent.mkdir(mode=0o700, exist_ok=True)
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(json.dumps(report, indent=2))
    if report["blocked"]:
        return 2
    return int(not all(row["matched"] for row in report["rows"]))


if __name__ == "__main__":
    sys.exit(main())
