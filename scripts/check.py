"""Run from the repository root with the development environment activated."""

import subprocess
import sys

for args in (
    ["ruff", "check", "apps/api", "packages", "tests", "apps/demo-app", "scripts"],
    ["ruff", "format", "--check", "apps/api", "packages", "tests", "apps/demo-app", "scripts"],
    ["pytest", "-q"],
    ["unittest", "discover", "-s", "apps/demo-app"],
):
    subprocess.run([sys.executable, "-m", *args], check=True)
