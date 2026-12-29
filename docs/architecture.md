# Cliff architecture

## Running backend

The [operator backend](backend.md) runs FastAPI, SQLAlchemy Core, SQLite, a single investigation worker and a separate trusted promotion lane. Public ticket creation commits the initial case and receipt together. Engineers select a server-defined Mercury scope and start the existing investigator. Its checkpoint sink writes sanitized snapshots, ordered events, test observations and digest-addressed images. Long-running work stays outside HTTP requests. A new attempt retains the parent ticket and has its own run ID, evidence offsets and decision.

The controller serializes write transitions with SQLite BEGIN IMMEDIATE. Decisions bind to an immutable revision pair, exact patch digest and canonical evidence proof. The release executor rechecks those records and the active source at claim and at activation. Only controller-produced evidence can enter that path. CLI execution and HTTP execution share the graph. The command uses local files, while the service streams after durable SQLite commits. The [engineering workspace](design-system.md) uses typed authenticated HTTP and replayable streams. Server state and evidence persist independently of browser sessions.

The demo has a single trusted live slot, a separate loopback listener, and no remote deployment or release API available to the agent. During a change, the slot lock keeps incoming requests from observing an unverified application. Durable success follows the in-process health check, the approved profile and a conditional update of the live pointer in the same transaction. In-flight requests already holding the old demo can finish. Activation failure restores the earlier instance and records the recovery outcome. SQLite startup resumes the last durable pointer and explicitly interrupts any unfinished worker records.

## Target investigation machine

Each row lists allowed successors. All other transitions are denied. Backend code checks preconditions and writes the state and append-only audit event in one transaction using transactionally checked state and evidence digests. The model may propose a classification, diagnosis or diff. Only the backend changes state.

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

Moving from approved to releasing requires an authenticated engineer action, a current baseline, the original proof and a unique global claim. A separate worker revalidates the records before activation. Successful checks yield verified. Pre-activation failure yields release_failed. An unsuccessful activation yields rolled_back after a healthy restoration, or recovery_failed when health cannot be established. An interrupted claim requires operator inspection.

Only one candidate can move off the pinned fixture in this version. Competing approvals become stale on activation. Shop sessions reset on reload.

## Trust boundaries and limits

Treat tickets, logs, repository files, browser content and model responses as hostile data. Redact secrets before inference or storage, bound output, escape rendered evidence and keep policy outside prompts. A trusted broker maps typed operations to fixed commands and enforces deadlines. The agent receives no shell, host Docker socket, deployment credentials or production write path. Only the separate release service would hold scoped credentials.

The legacy Compose smoke fixture runs independently. The trusted local controller also manages disposable Mercury cases. Docker shares the kernel. Keep all demonstrations on loopback with synthetic data and reviewed sources. Shared local tokens, an operator-writable database and filesystem, and single-process workers provide limited demo isolation. Durable job resumption, production IAM and independently verifiable audit storage remain future work.
## Mercury investigation controller

From repository root with full Git history and a trusted local Linux Docker daemon, install the API requirements. Run python -c "from sandbox.manager import build; build()" before creating cases. The build copies only fixed baseline assets plus trusted worker code and downloads dependencies. Require trusted builds and tags. Each investigation resolves the image ID once. Base tags and indirect dependencies can drift between builds.

    from sandbox.manager import SandboxManager

    with SandboxManager("delivery") as case:
        print(case.invoke(operation="reproduce_issue"))
        print(case.invoke(operation="register_regression_test", spec="studio_checkout"))

Only expose the validated invoke interface via a trusted broker. The manager object, Docker CLI, scope, baseline pin, tests, artifact store and evaluation records remain host-controlled. The HTTP controller offers scoped job commands. Tool invocation and sandbox management stay private. Treat all tool output as untrusted synthetic data. Escape it before display and redact it before inference. Keep real secrets out of Mercury entirely.

The source stream is pinned by scripts/mercury.rev. The manager applies one exact zero-context unified edit within a scoped grammar. No repository paths are resolved from tool input. The original bytes remain available for comparison. Candidate hashes identify shop.py in the fixed snapshot. Diff hashes cover the canonical LF patch. Browser operations replay a bounded sequence from reset. Screenshots are stored in memory by SHA-256. The frozen API profile checks the known baseline signature before enabling edits and reruns against a fresh candidate. A failed baseline assertion is expected. Infrastructure failures carry a separate classification. Existing suite failures currently surface as command failures. These records alone cannot authorize release.

Containers use read-only roots, temporary storage, numeric unprivileged users and no published ports. Probes share only the case network namespace with the app. Browser routing and fixed HTTP paths constrain access to loopback. Tests run separately. The context manager removes cases on exit with a ten-minute watchdog and 64 calls per investigation. Cancellation is best effort during daemon outages or controller crashes. Operator cleanup may be needed. Chromium relies on container isolation with Playwright defaults. Use only reviewed synthetic fixtures. A shared kernel and the trusted local daemon are insufficient for hostile repositories.

Run CLIFF_DOCKER_TEST=1 python -m pytest tests/test_docker_mercury.py from a Linux shell to build and exercise the case. Keep the host-only test patch and tests outside future agent context.

## Operator investigation graph

The [investigator](investigations.md) accepts a provider and a checkpoint sink. Use the [operator workflow](backend.md) to attach it to persisted tickets. The earlier one-node triage example remains available for independent tests.

## Mercury conversations

The storefront help panel and customer portal share one origin and a cookie session. A customer's account owns threads within the single Mercury demo. Each thread uses the engineering ticket ID. Creation writes the ticket, thread and initial message together. Returning customers read a server-filtered history and a public progress label. Internal notes and investigation details stay in the team view. The customer session grants no operator privileges.

The team inbox polls for changed tickets every three seconds. An open conversation polls every two seconds. SQLite retains replies while either participant is away. The investigation snapshot captures public customer context at launch. A later message requires another investigation to affect that input. Feature planning precedes investigation and has no release authority.

The local preview desk is an explicit development capability. Production use would require verified organization membership, a trusted product-to-repository binding, managed identity, abuse controls and retention rules. This prototype connects only Mercury. Browser tests in apps/web/live/desk.spec.ts use separate sessions and create synthetic data, so run them against a disposable database.

## Investigations and engineer revisions

A ticket holds the conversation and can have several investigation runs. Investigations is the execution history. It shows what Cliff tried, what Mercury returned, and which checks failed or passed. Reviews is the decision queue. Releases records promotion and verification on the local store. A product decision in the conversation never substitutes for any engineering gate.

An engineer can inspect a saved candidate in the review by opening the exact diff and choosing **Open sandbox code**. GET /investigations/{key}/workspace reconstructs shop.py from the pinned Mercury snapshot and recorded patch, checks both digests and returns the source and zero-based changed line. The UI shows one-based line numbers. Closing the editor discards local drafts. A simulated run is read-only.

POST /investigations/{key}/revisions accepts the baseline, revision, digest, proof and replacement line. The API verifies role, scope, original binding, run state and live baseline. It reconstructs the diff using the original edit grammar. The worker takes no command, path, test or credential from the browser. The approved Mercury grammar restricts each of the three demo cases to a specific line and expression. Docker, a trusted image and the pinned Git baseline are required.

Confirming a revision supersedes the pending candidate and queues a new investigation on the same ticket. The original evidence stays accessible. Cancellation or an infrastructure failure leaves the earlier candidate retired. Start a new investigation to recover if no candidate was recorded. The worker reproduces the frozen failure on the baseline, applies the edit in a disposable sandbox, checks the resulting diff and runs regression and existing tests. Failed validation can be corrected if a scoped candidate was recorded. Approval and local release remain distinct actions bound to the new run and evidence. An approved or released run is locked. No interactive shell, host mounts or production deployment are provided.

## Ticket navigation and customer verification

The inbox is the engineering starting point. Each customer conversation keeps its ticket ID throughout triage, investigation attempts, review and release. The list and conversation share a desktop view. Back to inbox restores the filter, search and scroll position on small screens. Inbox position is per tab. The last public message number seen per thread is local to the browser profile. The unread indicator is a reading aid. It grants no access and is independent of the needs-reply filter. Use a separate browser profile for each operator on a shared computer.

The conversation shows the latest scoped run and the next person who needs to act. Open engineering details to see previous attempts. Engineering evidence, decisions and release records still require operator authorization. The workflow supports scoped Mercury repairs. Accepting a feature request records a planning decision.

The release executor writes one customer-visible message in the transaction that records a verified release on a linked Mercury ticket. The customer portal offers a retry link and two decisions. The confirmation endpoint checks session ownership, the current live run, its verified status, and the public message sequence again during the write. A conflicting reply or repeat submission returns 409. Private notes stay outside this sequence. A customer can resolve or reopen the original ticket and retain earlier messages and evidence. This action never triggers another deployment.

The local browser exercise in apps/web/live/desk.spec.ts uses separate sessions for the live support exchange. Release prompts and decision-navigation states use browser fixtures. The API integration tests in tests/test_desk.py exercise the persisted verification gate using a disposable database.

## Deleting a ticket

An engineer may DELETE /tickets/{key} after confirmation in the inbox. A SQLite v3 tombstone and audit record remove it from both desks, block direct ticket and conversation access, and prevent a fresh investigation. Active work, pending reviews and approved releases must finish or be decided first. Deletion is logical. The original data and engineering evidence remain stored for audit and replay. This is not a personal data erasure facility.
