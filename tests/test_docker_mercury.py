"""Trusted host-only integration scenario. Never include in investigation context."""

import json
import os
import subprocess
import pytest
from sandbox.manager import SandboxManager, build
from sandbox.policy import delta


@pytest.mark.skipif(os.getenv("CLIFF_DOCKER_TEST") != "1", reason="requires local Linux Docker")
def test_container_case():
    build()
    with SandboxManager("delivery") as case:
        case.start()
        name = case.app

        def tool(operation, **args):
            result = case.invoke(operation=operation, **args)
            assert result.exit_code in (0, 1), result
            return result

        observation = tool("reproduce_issue")
        assert observation.artifacts and "Enter a valid postal code" in observation.output
        assert "Delivery validation failed" in tool("inspect_application_logs").output
        first = tool("register_regression_test", spec="studio_checkout")
        assert first.exit_code == 1 and json.loads(first.output)["observed"]["status"] == 422
        assert (
            case.invoke(operation="register_regression_test", spec="compact_reload").exit_code == 2
        )
        original = case.original
        fix = delta(original, original.replace(b'"postalCode"', b'"postal_code"'))
        assert tool("apply_patch", patch=fix).exit_code == 0
        second = tool("run_regression_test")
        assert second.exit_code == 0 and second.candidate != first.candidate
        assert tool("run_existing_tests").exit_code == 0
        assert case.original == original
    assert subprocess.run(["docker", "container", "inspect", name]).returncode != 0
