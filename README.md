# Cliff

Cliff is a software engineering prototype that connects customer support with code review. It helps engineers reproduce reported bugs, inspect a proposed fix and decide whether to release it. **Mercury**, a local store with deliberately seeded defects, is the application Cliff investigates.

![Cliff's customer report form](docs/previews/core-stone.png)

## Why Cliff exists

A customer selects a saved address at checkout. The postal code is visible, but the store rejects it. The engineer needs to know which address the customer selected, whether the failure happens on a clean copy of the store and whether a proposed fix still accepts other saved addresses.

Cliff keeps that conversation, the reproduction steps and the proposed change linked to one ticket. Customers can follow the discussion without reading internal notes. Engineers can trace a change back to the report that prompted it.

## Architecture

```mermaid
flowchart LR
  U[Reporter] --> W[Next.js workspace]
  H[Engineer] --> W
  W -->|HTTP commands| A[FastAPI controller]
  A -->|Snapshot and audit| D[(SQLite)]
  D -->|Durable events| A
  A -->|Authenticated SSE| W
  A --> J[Investigation worker]
  J <-->|Structured proposals| G[Gemini]
  J -->|Validated tools| B[Sandbox manager]
  B -->|Fixed inputs| M[Disposable Mercury]
  B -->|Frozen probes| T[Validation worker]
  T --> M
  J -->|Diff and evidence| D
  A -->|Bound approval and separate release request| R[Release executor]
  R -->|Recheck, activate and verify| L[Local live Mercury]
  R --> D
```

- **Customer and engineering workspaces.** The Next.js frontend gives customers a support thread and engineers an inbox, investigation history and code review tools. The public walkthrough uses browser-local examples and simulated decisions.
- **Controller.** FastAPI validates requests, checks permissions and records tickets, investigation events and decisions in SQLite through SQLAlchemy. The workspace can replay saved events after a refresh.
- **Investigator.** LangGraph coordinates the investigation. Gemini can suggest a cause or a repair. The controller limits which tools can run, which files can change and how the repair is tested.
- **Sandbox and release executor.** A disposable Docker environment holds the working copy. A separate release executor can promote an approved revision to the local Mercury store. The investigator has no release credentials.

## From report to release

1. **Report.** A customer describes what happened and what they expected. An engineer can ask for details, explain expected behavior or start an investigation.
2. **Reproduce.** Cliff tests the reported behavior against a clean baseline. The check must fail for the reported reason. A startup error or timeout leaves the defect unconfirmed.
3. **Investigate.** The engineer can inspect the timeline, logs, source observations and test output in Investigations. Cliff uses that evidence to propose a focused change.
4. **Validate.** Cliff runs the same regression check against the candidate, then runs the existing tests. Engineers can compare the results with the original failure.
5. **Review.** Reviews opens on the code diff. An engineer can reject the proposal, revise the affected line and request fresh checks, or approve the exact validated revision. Editing the code invalidates the earlier approval.
6. **Release and verify.** An authorized engineer separately requests release. Cliff rechecks the approved revision, activates it locally and verifies the running store. If verification fails, Cliff attempts to restore the previous revision and blocks further releases if it cannot confirm recovery.

![Example investigation showing the customer report and proposed repair](docs/previews/inspection.png)

The screenshots show simulated cases. The prototype is designed for controlled Mercury code. Running arbitrary third-party repositories would require stronger isolation.
