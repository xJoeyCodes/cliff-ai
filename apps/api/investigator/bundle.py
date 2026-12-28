"""Trusted local investigation record. IDs in report are zero-based evidence offsets."""

import json
import os
import time
from pathlib import Path

from sandbox.policy import digest
from .graph import Case


def summary(case: Case):
    def reference(index):
        item = case.evidence[index]
        return {
            "id": index,
            "tool": item.operation,
            "sandbox": item.investigation_id,
            "revision": item.candidate,
            "result": item.output,
            "classification": item.classification,
            "exit_code": item.exit_code,
            "artifacts": item.artifacts,
        }

    return {
        "investigation": case.id,
        "execution": "blocked"
        if case.failure == "missing_configuration"
        else "simulation"
        if case.simulated
        else "live",
        "provider": case.model,
        "description": case.ticket.description,
        "triage": case.intake,
        "stage": case.stage,
        "failure": case.failure,
        "baseline": case.baseline,
        "observations": [reference(i) for i in case.reproduction],
        "proposed_causes": case.hypotheses,
        "proposed_edits": case.repairs,
        "candidate": case.candidate,
        "patch": case.diff,
        "patch_digest": digest(case.diff.encode()) if case.diff else None,
        "spec": case.frozen,
        "validation": [reference(i) for i in case.validation],
        "usage": case.usage,
        "review": case.report,
    }


class Bundle:
    def __init__(self, folder: Path):
        folder.mkdir(mode=0o700, parents=True, exist_ok=False)
        self.folder = folder

    def write(self, name, value):
        temp = self.folder / (name + ".tmp")
        temp.write_text(
            json.dumps(value, ensure_ascii=False, indent=2, default=lambda val: val.model_dump()),
            encoding="utf8",
        )
        for attempt in range(6):
            try:
                os.replace(temp, self.folder / name)
                return
            except PermissionError:
                if attempt == 5:
                    raise
                time.sleep(0.02 * 2**attempt)

    def __call__(self, case: Case):
        self.write("state.json", case.model_dump(mode="json"))
        self.write("report.json", summary(case))

    def artifact(self, key, data):
        if digest(data) != key or not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("invalid screenshot")
        (self.folder / (key + ".png")).write_bytes(data)
