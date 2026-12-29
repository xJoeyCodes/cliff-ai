"""Run from the repository root with the development environment activated."""

import subprocess
import sys

for args in (
    [
        "ruff",
        "check",
        "evals",
        "apps/api",
        "packages",
        "tests",
        "apps/demo-app",
        "scripts",
        "sandbox",
    ],
    [
        "ruff",
        "format",
        "--check",
        "evals",
        "apps/api",
        "packages",
        "tests",
        "apps/demo-app",
        "scripts",
        "sandbox",
    ],
    ["pytest", "-q"],
    ["unittest", "discover", "-s", "apps/demo-app"],
):
    subprocess.run([sys.executable, "-m", *args], check=True)
