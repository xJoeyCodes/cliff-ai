# Investigating Mercury

The entry point is an operator command from the repository root. Use a trusted full Git checkout, Python 3.13 with apps/api/requirements.txt installed, a local Docker daemon for Linux containers and only fictional Mercury tickets. Activate the Python environment in the current shell. Build the trusted image once after reviewing the baseline and worker.

    python -c "from sandbox.manager import build; build()"

Supply GEMINI_MODEL and GEMINI_API_KEY through the process environment. Pick a Gemini model with function calling. The investigator uses the fixed Google endpoint. The older triage demo has separate configuration. No provider or browser fallback occurs.

    (Get-Content evals/mercury/cases.json -Raw | ConvertFrom-Json)[0].ticket | python -m apps.api.investigator delivery

For a custom ticket on a Unix shell:

    echo 'The maximum price hides matching items at the exact limit.' | python -m apps.api.investigator budget --limits '{"requests":12,"tokens":40000,"calls":24,"seconds":240,"attempts":1}'

The operator authorizes delivery, budget or layout. Supply only the description on stdin. Do not submit credentials. The runner has no reason to read the evaluation directory or tests from the control plane. Keep this repository outside any model workspace. The public ticket route stays intake-only. Invoke the graph independently to keep Docker and provider credentials off the public request path.

## Decisions and assertions

The model chooses an offered function at each decision. The controller validates the proposal and emits a typed event. Content from tools, source, logs, tickets and prior findings is data. Only the controller opens a sandbox, derives a canonical diff and executes validation. There is no model-supplied command string, URL, arbitrary file write, release operation or pass flag.

A scoped operator profile supplies a single available regression ID. Registration freezes its trusted assertions in the sandbox. Baseline failure must match the known symptom. A model can stop as unconfirmed. After reproducing, the graph gathers logs, requests source observations and checks citations. A cited cause is a model hypothesis. Engineers must assess causality, relevance and remaining risk. The agent proposes original and replacement lines from observed code. Scope restrictions and canonical diff comparison limit what reaches Mercury. A new attempt allocates a fresh case sandbox and repeats registration against the same profile. The controller checks both validation records against the inspected candidate hash. A passing run may enter human review. The existing approval gate is separate.

The helper Limits defaults to 16 provider requests, 64,000 reported tokens, 32 tools, two investigation attempts, a 30-second provider timeout and 300 seconds overall. Each request can retry once on transient errors within the request budget. Each generation is limited to 2,048 output tokens. Reported usage is checked at response boundaries. A final call can exceed the token threshold and its result is rejected. Missing usage on transport failures is counted separately. This is an execution guard, not an exact billing cap. Cleanup may outlast a deadline while an in-flight Docker startup finishes. Engine.cancel() requests cooperative cancellation from the same event loop.

## Evidence handling

The CLI prints a generated directory under .investigations. State snapshots contain typed events, sanitized tool inputs and results, identifiers, measurements and proposal history. report.json links these observations by zero-based index. Each PNG is named by its SHA-256. Structured reports distinguish simulation, blocked execution and live operation. Failure cases may have no patch or validation. Never infer approval from a proposed edit. Test scripts use synthetic answers and synthetic observations only. No production release credentials or release calls belong in the investigator.

Checkpoints are local diagnostic snapshots. Recovery after interruption requires a fresh run. A crash can leave the summary one event behind state.json. Store the directory privately, escape untrusted content when displaying it, and remove it after review. Known-key and credential-pattern filtering cannot recognize every possible secret. Screenshots contain rendered synthetic content. Only use reviewed fixtures. Keep model tracing disabled and exclude prompts and private reasoning from investigation activity.

Run python -m pytest -q tests/test_investigator.py tests/test_provider.py to exercise deterministic control locally. The opt-in sandbox integration in docs/architecture.md checks the separate container boundary. For a genuine evaluation, inspect the generated report, its referenced sandbox IDs, initial failing observation, exact diff and both candidate records. A host-only observation or scripted graph run cannot establish a model repair.