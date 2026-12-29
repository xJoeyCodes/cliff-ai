"""Replay an engineer's edit through the same trusted Mercury tool boundary."""

import json

from apps.api.investigator.graph import Case
from sandbox.manager import PROFILES, SandboxManager
from sandbox.policy import digest


async def replay(ticket, scope, patch, sink, stop):
    # This runs in the existing bounded investigation worker, off the HTTP loop.
    case = Case(ticket=ticket, scope=scope, model="engineer", simulated=False)
    spec, initial, target = PROFILES[scope]
    case.frozen = spec
    case.stage = "reproducing"
    with SandboxManager(scope) as box:
        case.sandbox_ids.append(box.id)

        def tool(name, **options):
            if stop.is_set():
                raise InterruptedError()
            result = box.invoke(operation=name, **options)
            case.evidence.append(result)
            for key in result.artifacts:
                sink.artifact(key, box.artifacts[key])
            sink(case)
            return result

        case.reproduction.append(0)
        before = tool("register_regression_test", spec=spec)
        if (
            before.exit_code != 1
            or before.classification != "assertion_failed"
            or json.loads(before.output) != {"spec": spec, "observed": initial, "passed": False}
        ):
            raise ValueError("unexpected baseline")

        case.stage = "patching"
        applied = tool("apply_patch", patch=patch)
        diff = tool("inspect_diff")
        if (
            applied.exit_code
            or diff.exit_code
            or applied.candidate != diff.candidate
            or json.loads(diff.output) != {"diff": patch, "digest": digest(patch.encode())}
        ):
            raise ValueError("candidate mismatch")

        case.diff = patch
        case.candidate = diff.candidate
        case.stage = "validating"
        case.validation.append(len(case.evidence))
        after = tool("run_regression_test")
        case.validation.append(len(case.evidence))
        suite = tool("run_existing_tests")
        ok = all(
            record.exit_code == 0
            and record.classification == "ok"
            and record.candidate == case.candidate
            for record in (after, suite)
        )
        if ok:
            result = json.loads(after.output)
            ok = (
                result["spec"] == spec
                and result["passed"] is True
                and all(result["observed"].get(k) == v for k, v in target.items())
                and bool(json.loads(suite.output).strip())
            )
        case.report = {"eligible": ok, "scope": scope, "revision": case.baseline}
        if ok:
            case.stage = "awaiting_engineer_review"
        else:
            case.stage = "repair_validation_failed"
            case.failure = "candidate_rejected"
    return case
