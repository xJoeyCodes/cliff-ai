from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Ticket(Record):
    description: str = Field(min_length=1, max_length=8000, pattern=r"\S")


class Triage(Record):
    outcome: Literal["needs_more_information", "not_a_software_defect", "gathering_context"]


class Investigation(Record):
    id: str
    ticket: Ticket
    state: Literal[
        "triaging",
        "needs_more_information",
        "not_a_software_defect",
        "gathering_context",
        "initializing",
        "reproducing",
        "unable_to_reproduce",
        "diagnosing",
        "patching",
        "validating",
        "investigation_failed",
        "repair_validation_failed",
        "awaiting_engineer_review",
    ]


class Evidence(Record):
    investigation_id: str
    artifact: str
    summary: str


class ToolCall(Record):
    operation: Literal["read_source", "run_reproducer", "run_regression"]
    investigation_id: str


class Change(Record):
    digest: str = Field(pattern="^[0-9a-f]{64}$")
    baseline: str = Field(min_length=1)
    candidate: str = Field(min_length=1)


class Patch(Record):
    change: Change
    diff: str


class TestResult(Record):
    change: Change
    suite: Literal["reproducer", "regression"]
    passed: bool
    evidence: Evidence


class Approval(Record):
    engineer: str
    change: Change
    decision: Literal["approved", "rejected"]
    at: datetime


class Release(Record):
    change: Change
    state: Literal[
        "pending",
        "releasing",
        "released",
        "release_failed",
        "release_verification_failed",
        "verified",
        "rolled_back",
    ]


class AuditEvent(Record):
    investigation_id: str
    actor: str
    action: str
    at: datetime
