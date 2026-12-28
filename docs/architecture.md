# Cliff architecture

## Running slice

One local FastAPI process owns SQLAlchemy Core and a SQLite file. POST /tickets accepts a bounded, nonblank description, assigns a random case ID and commits the ticket and initial investigation together. GET /investigations/{id}/events sends an SSE state snapshot, polls every two seconds and emits changes or a heartbeat. Reconnecting reads the latest snapshot. There is no event replay. The Next workspace uses a same-origin development rewrite to the loopback API and shows a receipt.

Tickets stay in triaging. The one-node LangGraph in apps/api/triage.py runs independently with an injected Provider. Gemini uses generateContent with a structured schema. Pydantic rejects invalid proposals. The public API never invokes the provider. The gate in apps/api/gate.py is a pure predicate for trusted inputs. There are no review, execution or release endpoints.

## Target investigation machine

Each row lists allowed successors. All other transitions are denied. Backend code checks preconditions and writes the state and append-only audit event in one transaction using a version check. The model may propose a classification, diagnosis or diff. Only the backend changes state.

| From | To | Required evidence or action |
| --- | --- | --- |
| triaging | needs_more_information, not_a_software_defect, gathering_context | Validate classification and required inputs |
| gathering_context | initializing | Resolve demo target, immutable baseline, redacted logs and relevant files |
| initializing | reproducing | Trusted runner creates fresh isolated fixture |
| reproducing | unable_to_reproduce, diagnosing | Record bounded attempts, failing assertion, trace and environment |
| diagnosing | patching | Link causal explanation to evidence and source |
| patching | validating | Enforce path and size limits, apply diff to baseline and record candidate revision |
| validating | repair_validation_failed, awaiting_engineer_review | Reproducer must fail on baseline and pass on candidate. Require full regression pass on that same candidate |

Any active step can end in investigation_failed on infrastructure or schema errors after bounded retries. Stop and destroy the container on timeout. Preserve sanitized evidence. A clarification, revised patch or retry creates a linked new attempt. Terminal outcomes keep their history.

## Review machine

No review → awaiting_engineer_review only on successful validation. Show baseline, candidate, exact diff, reproduction, diagnosis, evidence, test commands and results, uncertainties and rollback plan. Awaiting → approved or rejected only through an authenticated engineer action with target-specific authorization. Store server-derived identity, time, case, decision, SHA-256 of exact UTF-8 diff bytes and both immutable revisions. Reject stale decisions atomically. Rejection closes the attempt. Editing invalidates validation and approval.

## Release machine

Approved → pending creates a unique release for the case and change. Pending → releasing requires the trusted release service to reload the current decision, verify identity and scope, rederive candidate from baseline and patch, check provenance of both passing suites and run eligible against the current target. Atomically claim once and use a conditional baseline update with the release ID as idempotency key. Deploy only the validated artifact. A stale target requires fresh validation and review.

Releasing → released on confirmed activation or release_failed on definite failure. Reconcile an ambiguous timeout against the actual target before retrying. Released → verified after health, version and defect checks or release_verification_failed on mismatch. Freeze further changes, alert the engineer and require authorized rollback to the recorded baseline. Mark rolled_back only after verifying restoration. Audit every attempt and decision including failures.

## Trust boundaries and limits

Treat tickets, logs, repository files, browser content and model responses as hostile data. Redact secrets before inference or storage, bound output, escape rendered evidence and keep policy outside prompts. A trusted broker maps typed operations to fixed commands and enforces deadlines. The agent receives no shell, host Docker socket, deployment credentials or production write path. Only the separate release service would hold scoped credentials.

Compose runs a fixed, reviewed Python fixture without network, writable mounts or elevated privileges. The developer invokes Docker. A future executor needs a watchdog, disposable workspaces and bounded artifact export. Docker shares a kernel and is inadequate for arbitrary hostile third-party repositories. Keep this demo local with synthetic data. Authentication, authorization, durable orchestration, migrations, tamper-resistant evidence and audit storage, rollback and deployment remain future work. The current gate cannot authenticate records or establish provenance on its own.