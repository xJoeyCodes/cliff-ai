# Cliff

Cliff is a local engineering workspace for turning a customer ticket into a reproducible defect, a small proposed patch and a decision an engineer can audit. **Mercury** is the deliberately faulty store it investigates. Everything from the cart to the release target runs on one development machine.

[Run the checkout demo](docs/demo.md) · [Inspect the measurements](docs/evaluation.md) · [Read the security review](docs/security.md) · [Operator API](docs/backend.md)

![Cliff ticket intake in the Stone theme](docs/previews/core-stone.png)

## The problem

“Checkout rejects my saved address” could be a data problem, an expected restriction or a regression. A plausible explanation alone gives an on-call engineer little reason to ship a patch. Cliff records the original observation, the exact change, and the outcome of running the same check again. The engineer can challenge the diagnosis, reject a repair or approve one particular revision.

The prototype deliberately handles one reviewed store, three defect scopes and a small edit grammar. That makes it possible to inspect every step from ticket through local verification. It also limits which bugs the system can fix.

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

- **Workspace** — Next.js, React, TypeScript, Tailwind, Radix, Zod, TanStack Query and Playwright. The activity view resumes from persisted SSE events. Evidence, patches and tests have separate inspection views.
- **Controller** — Python, FastAPI, Pydantic, SQLAlchemy Core and SQLite. One investigation worker and one release worker keep blocking execution away from the HTTP request path.
- **Investigator** — LangGraph orchestrates bounded Gemini function calls. Operator-selected scopes, tool argument validation, evidence references and test results constrain proposals.
- **Execution** — The operator owns Docker and the pinned Git baseline. Fresh cases receive the approved fixture and fixed entry points. The separate Mercury listener on port 8100 serves the selected local revision.
- **Evaluator** — Host-only labels and reference edits exercise the same graph offline. The live lane uses a real provider and Docker. Neither lane has an approval or release client.

[Architecture and transitions](docs/architecture.md) · [Investigation limits](docs/investigations.md) · [Mercury fixture](docs/mercury.md) · [Design system](docs/design-system.md)

## From report to release

1. Submit observed behavior and expected behavior. An engineer selects a scope and explicitly starts work.
2. Triage can ask for more information or recognize expected behavior. A defect proceeds to a clean copy of the pinned store.
3. The controller freezes an operator-owned regression profile. The original must fail in the expected way. A timeout or failed startup is insufficient.
4. The investigator reads allowed source, cites observations and proposes one scoped edit. The controller checks the grammar, diff and candidate digest. It reruns the frozen check and the existing suite.
5. An engineer inspects the evidence, exact diff, residual risk and test outputs. Approval binds the baseline, patch digest, candidate revision and proof of validation. A separate request authorizes local promotion.
6. The executor rechecks the binding and live pointer, claims the slot, runs health and application checks, and records the result. A failing activation restores and checks the prior version. If restoration health is uncertain, releases stop.

![Simulated investigation in the workspace](docs/previews/inspection.png)

[Inspect a mobile decision](docs/previews/core-approval.png) · [See a failed verification](docs/previews/core-recovery.png) · [See a verified release](docs/previews/core-verified.png). These are synthetic browser previews. The sign-off controls in the decision preview use intercepted test data.

## Quick start

Use a full Git checkout with the revision in [scripts/mercury.rev](scripts/mercury.rev). Install Python 3.13, Node 22 and npm. Run the following from the repository root in PowerShell. On Unix, activate with `source .venv/dev/bin/activate`.

```powershell
python -m venv .venv/dev
.venv/dev/Scripts/Activate.ps1
python -m pip install -r apps/api/requirements.txt
python -m pip install -r apps/demo-app/requirements.txt
git cat-file -e "$(Get-Content scripts/mercury.rev)^{commit}"
python -m evals.run scripted
python -m evals.run controls
```

The last two commands run without credentials, external inference or Docker. Use a trusted checkout for the host fixture. The evaluation script runs reference edits and never writes to an operator database.

**Start the local application** in the activated shell. Environment settings are read from the process. [.env.example](.env.example) lists the names. Keep different, temporary bearer values for each role and use fictional tickets.

```powershell
$env:CLIFF_SUPPORT_TOKEN = python -c "import secrets; print(secrets.token_hex(32))"
$env:CLIFF_ENGINEER_TOKEN = python -c "import secrets; print(secrets.token_hex(32))"
$env:CLIFF_DATABASE_URL = 'sqlite:///./cliff.db'
python -m apps.api.demo
```

Startup initializes or migrates SQLite and reopens the last verified local revision. For a new demonstration stop the service and select a fresh database filename. The old file retains the prior audit trail. In a second shell:

```sh
cd apps/web
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [Cliff](http://127.0.0.1:3000) to choose a workspace. The [Mercury storefront with support](http://127.0.0.1:3000/shop) embeds the local shop on port 8100. The [API explorer](http://127.0.0.1:8000/docs) describes both interfaces. See the [demo guide](docs/demo.md) for engineer credentials and cart reset instructions.

### Try both sides of a request

1. Open [Mercury support](http://127.0.0.1:3000/mercury) on a phone-sized window. Create a fictional account with a unique demo password. Choose **New request**, describe a problem or suggest a feature, and send it.
2. Open the [engineering inbox](http://127.0.0.1:3000/inbox) in a second window. Sign in with the engineer token and open the subject. Send an internal note, then a public question. Reply from the customer window. Open conversations refresh every two seconds. Either person can leave and return later.
3. Decide whether to pursue a feature from the message menu. Acceptance lets an engineer investigate. Each code change still requires sandbox validation, engineer review and a separate release action. Use [direct intake](http://127.0.0.1:3000/new) for standalone reports.

For a **loopback-only conversation demo**, set CLIFF_LOCAL_PREVIEW=1 and CLIFF_DEMO_CHAT=1 before starting the API and NEXT_PUBLIC_CLIFF_LOCAL_PREVIEW=1 before starting Next in development. Anyone with local preview access can then read team notes, reply and record product decisions. Use fictional content. Investigation launch, approval and release require a separate authorized session. Restart without those flags for the authenticated workflow.

**Live investigations** require a trusted Linux-container Docker daemon, a reviewed sandbox image and a valid function-calling Gemini model. Run the image build from the repository root. Supply `GEMINI_MODEL` and `GEMINI_API_KEY` to the API shell before launch. The provider receives synthetic ticket text and selected observations. A run may incur provider charges.

```sh
python -c "from sandbox.manager import build; build()"
```

[Live checkout walkthrough and recovery](docs/demo.md) · [Testing and troubleshooting](docs/verification.md)

## Measured results

The [recorded run](docs/results/scripted.json) used a scripted provider with controller-supplied labels and reference proposals. It exercised the graph, real Mercury API behavior, patch policy and pinned tests on the host.

| Exercise | Observed |
| --- | --- |
| Five labelled tickets | 5/5 scripted classifications followed their expected routes |
| Checkout, price boundary and preference reload | 3/3 reproduced at baseline and 3/3 reference changes passed regression and existing tests |
| Four injected negative scenarios | 4/4 expected stops, including a rejected edit and exhausted request budget |
| [Controller integration suite](docs/results/controls.json) | 16/16 checks passed, including local promotion, stale approval and recovery |
| Genuine model-driven benchmark | 0 completed. No model configuration or Docker in this environment. Accuracy, real token use and cost are unknown. |

The [methodology](docs/evaluation.md) describes denominators and failure handling. Nine small scripted scenarios provide a reproducible controller check. They cannot estimate how often Gemini will diagnose or repair a new problem.

## Engineering boundaries

A full Git checkout preserves the original defects even when the working tree changes. SQLite serializes write claims locally. The narrow patch language is important because the local release executor loads a trusted module in process. Docker shares a kernel, shared bearer roles provide limited attribution, and the single-worker design interrupts unfinished work after restart. Keep this prototype on loopback with reviewed fixtures. See the [security review](docs/security.md) and [decision log](docs/decisions.md).

The next useful improvements are independent held-out probes on more stores, repeated live trials with an identified model revision, stronger isolation for unfamiliar code, and durable per-person identity and audit storage. Extending the edit grammar requires a new execution safety review.

### Repository map

| Path | Responsibility |
| --- | --- |
| [apps/web](apps/web) | Workspace, typed API client and browser checks |
| [apps/api](apps/api) | Graph, provider, HTTP API, SQL records, review and release executor |
| [apps/demo-app](apps/demo-app) | Mercury fixture and standalone preview |
| [packages/contracts](packages/contracts) | Shared domain records |
| [sandbox](sandbox) | Patch and tool policy, image builder and bounded worker |
| [evals](evals) | Controller-only tickets, scripted references and scoring |
| [tests](tests) · [scripts](scripts) | Infrastructure, policy, integration and operator checks |

See [AGENTS.md](AGENTS.md) for the local engineering and commit workflow.
