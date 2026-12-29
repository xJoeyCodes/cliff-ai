"""Run the browser against real isolated FastAPI and Mercury on loopback. No inference or release."""

import tempfile
import sys
import secrets
import os
import subprocess
import time
from pathlib import Path
import httpx

with tempfile.TemporaryDirectory(dir=".", prefix="ui-run-", ignore_cleanup_errors=True) as tmp:
    secrets_for_run = {
        "CLIFF_ENGINEER_TOKEN": secrets.token_hex(24),
        "CLIFF_SUPPORT_TOKEN": secrets.token_hex(24),
    }
    env = dict(
        os.environ,
        CLIFF_DATABASE_URL="sqlite:///" + Path(tmp, "local.db").resolve().as_posix(),
        **secrets_for_run,
    )
    for name in ("GEMINI_API_KEY", "GEMINI_MODEL"):
        env.pop(name, None)
    # Both children use temporary demo identities. The web
    # runner needs neither a database connection string nor a provider key.
    browser_env = {k: v for k, v in env.items() if k != "CLIFF_DATABASE_URL"}
    browser_env.setdefault("PLAYWRIGHT_CHANNEL", "chromium")
    with httpx.Client(timeout=7, trust_env=False) as http:
        for port in (8000, 3000, 8100):
            try:
                http.get(f"http://127.0.0.1:{port}")
            except (httpx.ConnectError, httpx.ConnectTimeout):
                continue
            raise RuntimeError("loopback port in use: " + str(port))
        service = subprocess.Popen(
            [sys.executable, "-m", "apps.api.demo"],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            for _ in range(400):
                if service.poll() is not None:
                    raise RuntimeError("operator startup failed")
                try:
                    heartbeat = http.get("http://127.0.0.1:8100/_revision")
                    if heartbeat.is_success:
                        openapi = http.get("http://127.0.0.1:8000/openapi.json").json()
                        if not {"/session", "/mercury", "/investigations/{key}/review"}.issubset(
                            openapi["paths"]
                        ):
                            raise RuntimeError("Wrong controller version")
                        print("Mercury revision", heartbeat.json()["revision"][:12], flush=True)
                        break
                except (httpx.ConnectError, httpx.ConnectTimeout):
                    pass
                time.sleep(0.3)
            else:
                raise RuntimeError("shop startup timeout")
            cmd = [
                "node",
                "node_modules/playwright/cli.js",
                "test",
                "--config=operator.config.ts",
                "--reporter=line",
            ]
            result = subprocess.run(
                cmd,
                cwd="apps/web",
                env=browser_env,
                capture_output=True,
                timeout=340,
            )
            output = (result.stdout + result.stderr).decode(errors="replace")
            for secret in secrets_for_run.values():
                output = output.replace(secret, "[redacted]")
            print(output[-3150:])
        finally:
            service.terminate()
            service.wait(timeout=14)
sys.exit(result.returncode)
