"""Export only reviewed Mercury files into a new disposable directory."""

import subprocess
import sys
from pathlib import Path
from tempfile import mkdtemp

revision = Path(__file__).with_name("mercury.rev").read_text().strip()
target = Path(mkdtemp(prefix="mercury-"))
for name in ("Dockerfile", "requirements.txt", "index.html", "shop.py", "test_shop.py"):
    content = subprocess.check_output(["git", "show", f"{revision}:apps/demo-app/{name}"])
    (target / name).write_bytes(content)
print(target)
