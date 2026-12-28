import json
from unittest.mock import patch

import pytest

from sandbox.manager import SandboxManager, REV
from sandbox.policy import baseline, delta


def repair(source):
    return delta(source, source.replace(b'"postalCode"', b'"postal_code"'))


def test_freeze():
    with patch("subprocess.check_output", wraps=__import__("subprocess").check_output) as command:
        original = command._mock_wraps
        command.side_effect = (
            lambda args, **kw: b"sha256:local" if args[0] == "docker" else original(args, **kw)
        )
        with patch.object(SandboxManager, "start"):
            manager = SandboxManager("delivery")
    manager.timer.cancel()
    manager.start = lambda: None
    manager.probe = lambda **kw: manager.profile[1]
    assert manager.invoke(operation="apply_patch", patch=repair(manager.original)).exit_code == 2
    assert (
        manager.invoke(operation="register_regression_test", spec="studio_checkout").exit_code == 1
    )
    assert (
        manager.invoke(operation="register_regression_test", spec="compact_reload").exit_code == 2
    )
    patch_text = repair(manager.original)
    assert manager.invoke(operation="apply_patch", patch=patch_text).exit_code == 0
    assert json.loads(manager.invoke(operation="inspect_diff").output)["diff"] == patch_text
    assert manager.original == baseline(REV)["shop.py"]
    assert manager.invoke(operation="run_regression_test").exit_code == 1
    manager.probe = lambda **kw: manager.profile[2]
    assert manager.invoke(operation="run_regression_test").exit_code == 0


@pytest.mark.parametrize("value", ["../shop.py", "test_shop.py", "Dockerfile", "/tmp/shop.py"])
def test_protected(value):
    from sandbox.policy import apply

    source = baseline(REV)["shop.py"]
    with pytest.raises(ValueError):
        apply(source, repair(source).replace("shop.py", value), "delivery")
