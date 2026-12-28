"""Trusted operator command. Never accept scope or limits from model output."""

import argparse
import asyncio
import json
import os
import shutil
import sys
from pathlib import Path
from typing import get_args

from packages.contracts.models import Ticket
from sandbox.policy import Scope
from .bundle import Bundle
from .graph import Case, Engine
from .provider import Gemini, Limits, clean


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("scope", choices=get_args(Scope))
    parser.add_argument("--limits", type=Limits.model_validate_json, default=Limits())
    args = parser.parse_args()
    ticket = Ticket(description=clean(sys.stdin.read(8001)))
    directory = Path(".investigations")
    missing = [name for name in ("GEMINI_API_KEY", "GEMINI_MODEL") if not os.getenv(name)]
    if not shutil.which("docker"):
        missing.append("docker")
    if missing:
        case = Case(
            ticket=ticket,
            scope=args.scope,
            model="gemini/unavailable",
            simulated=False,
            stage="investigation_failed",
            failure="missing_configuration",
            report={"eligible": False, "missing": missing, "execution": "blocked before inference"},
        )
        bundle = Bundle(directory / case.id)
        bundle(case)
    else:
        bundle = None

        def save(state):
            nonlocal bundle
            if bundle is None:
                bundle = Bundle(directory / state.id)
            bundle(state)

        engine = Engine(Gemini(), args.scope, args.limits, sink=save)
        case = asyncio.run(engine.run(ticket))
    print(
        json.dumps(
            {
                "directory": str(bundle.folder),
                "stage": case.stage,
                "failure": case.failure,
                "usage": case.usage.model_dump(),
            }
        )
    )
    return int(bool(case.failure))


if __name__ == "__main__":
    sys.exit(main())
