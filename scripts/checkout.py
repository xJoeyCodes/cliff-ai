"""Check the local Mercury workflow without approving changes or editing the live store."""

import argparse
import json
import os
from pathlib import Path
import shutil
import ssl
import subprocess
import tempfile

import httpx
from fastapi.testclient import TestClient

from apps.api import mercury, review
from apps.api.investigator.provider import Gemini
from sandbox.engine.worker import observe
from sandbox.manager import PROFILES, REV, SandboxManager, build
from sandbox.policy import digest


def settings():
    path = Path(".env")
    if path.is_file():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            name, sep, value = line.partition("=")
            if sep and name in ("GEMINI_API_KEY", "GEMINI_MODEL"):
                os.environ.setdefault(name, value.strip().strip("\"'"))
    os.environ.setdefault("GEMINI_MODEL", "gemini-3.5-flash")


def provider_check():
    model = Gemini()
    with httpx.Client(verify=ssl.create_default_context(), trust_env=False, timeout=25) as client:
        response = client.get(
            model.url.split(":generateContent")[0],
            headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
        )
        response.raise_for_status()
        if "generateContent" not in response.json()["supportedGenerationMethods"]:
            raise ValueError("model does not support generation")
    print("Provider ready:", model.name)


def check():
    original = review.fixture()["shop.py"]
    spec, failure, _ = PROFILES["delivery"]
    with tempfile.TemporaryDirectory() as folder:
        with TestClient(mercury.load(original, folder)) as app:
            observed = observe({"spec": spec}, app)
            if observed != failure:
                raise ValueError("baseline differs")
            print("Pinned checkout reproduced:", REV, digest(original), observed)
            app.post("/reset").raise_for_status()
            app.post("/cart/Field%20notebook").raise_for_status()
            control = app.post("/checkout/depot")
            if control.status_code != 200 or app.get("/shop").json()["orders"] != 1:
                raise ValueError("unexpected control checkout")
            print("Depot control passed:", control.status_code, "one order")


def isolate(rebuild):
    if not shutil.which("docker"):
        raise SystemExit(
            "Docker CLI unavailable. Start the local Linux engine and add docker to PATH."
        )
    platform = subprocess.check_output(
        ["docker", "info", "--format", "{{.OSType}}"], timeout=30
    ).strip()
    if platform != b"linux":
        raise SystemExit("Select a Linux container engine.")
    if rebuild:
        build()
    with SandboxManager("delivery") as box:
        evidence = box.invoke(operation="reproduce_issue")
        if (
            evidence.exit_code
            or not evidence.artifacts
            or json.loads(evidence.output)["status"] != PROFILES["delivery"][1]["status"]
        ):
            raise RuntimeError("missing browser evidence")
        before = box.invoke(operation="register_regression_test", spec=PROFILES["delivery"][0])
        if (
            before.exit_code != 1
            or json.loads(before.output)["observed"] != PROFILES["delivery"][1]
            or before.candidate != digest(review.fixture()["shop.py"])
        ):
            raise RuntimeError("unexpected sandbox result")
        print("Isolated baseline confirmed:", box.id, box.image, sorted(evidence.artifacts))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", action="store_true", help="Build the reviewed sandbox image")
    parser.add_argument("--provider", action="store_true", help="Verify Gemini model metadata only")
    parser.add_argument(
        "--baseline-only", action="store_true", help="Check the pinned local fixture without Docker"
    )
    args = parser.parse_args()
    if args.baseline_only and args.build:
        parser.error("--build requires a sandbox")
    check()
    if args.provider:
        settings()
        provider_check()
    if not args.baseline_only:
        isolate(args.build)


if __name__ == "__main__":
    main()
