# Cliff operator API

Run from the repository root in a full checkout with the API requirements installed. Use synthetic data and one local process per SQLite file. This is a trusted demo with two shared demo identities. Anyone holding an engineer token can act as the engineer. The database, host, pinned fixture, reviewed policy and local Docker daemon are trusted. Keep them private. There is no production authentication, remote deployment or durable multi-worker queue.

## Start without a frontend

Activate the development environment, then run the following PowerShell commands. Each invocation generates new process-local credentials. Avoid echoing the variables. Set GEMINI_MODEL and GEMINI_API_KEY separately in this shell for live investigations.

```powershell
$env:CLIFF_SUPPORT_TOKEN = python -c "import secrets; print(secrets.token_hex(32))"
$env:CLIFF_ENGINEER_TOKEN = python -c "import secrets; print(secrets.token_hex(32))"
$env:CLIFF_DATABASE_URL = 'sqlite:///./cliff.db'
python -m apps.api.demo
```

Use [Swagger UI](http://127.0.0.1:8000/docs), [ReDoc](http://127.0.0.1:8000/redoc) or [OpenAPI JSON](http://127.0.0.1:8000/openapi.json). The separate loopback Mercury listener serves [the store](http://127.0.0.1:8100/) and [its active source SHA-256](http://127.0.0.1:8100/_revision). Keep its port free. The shop uses an independent disposable in-memory account that resets on promotion and restart. A separately launched development shop on another port is outside this release target.

Before a live run, build the reviewed image with Docker from the repository root.

```sh
python -c "from sandbox.manager import build; build()"
```

The service reads the environment of the process. The example environment file documents variable names. Use two distinct bearer values of at least 16 characters. Missing or ambiguous values disable that identity. Use `Authorization: Bearer <value>`. Keep these credentials in a trusted local operator client. Never place them in tickets, query strings, model context or frontend bundles. Use a trusted server-side proxy for a future browser client. Bearer tokens are local demo credentials and travel over loopback HTTP.

**Offline exercise.** Run the following against disposable test databases without credentials, Gemini or Docker.

```sh
python -m pytest -q tests/test_backend.py tests/test_review.py tests/test_store.py
```

The tests inject controller fixtures in the test process. They exercise actual HTTP handlers, SQLite, approval checks, Mercury activation, post-release HTTP assertions and rollback. Their before/after investigation records are test inputs. There is no API to seed a passing run or bypass validation. With no live provider, the operator can demonstrate intake, authentication, execution failure, streaming and recovery. Review and deployment require a real validated result outside tests.

## Routes and identities

All paths below use the API listener. Public intake is write-only for the existing web form. Supply authorization to attribute intake to a demo user. Support can read ticket and investigation metadata across the synthetic shop. Engineers can also read evidence and act on candidates. Authenticated roles come from persisted server identities.

| Method and path | Access | Result |
| --- | --- | --- |
| GET /health | Public | SQLite connectivity |
| POST /tickets | Intake | 201, description and initial investigation receipt |
| GET /tickets?offset=0 | Support or engineer | Up to 100 newest tickets |
| GET /tickets/{t} | Support or engineer | Ticket with ordered investigations |
| POST /tickets/{t}/investigations | Engineer | 202, scope from the OpenAPI enum and queued ID |
| GET /investigations/{i} | Support or engineer | Durable state, progress, execution ID and usage when available |
| POST /investigations/{i}/cancel | Engineer | 202, queued or active work only |
| GET /investigations/{i}/events | Support or engineer | Bearer-authenticated investigation SSE |
| GET /investigations/{i}/evidence | Engineer | Ordered tool observations and PNG references |
| GET /investigations/{i}/artifacts/{id} | Engineer | Digest-checked binary PNG scoped to this run |
| GET /investigations/{i}/diff | Engineer | Canonical diff, change identity and proof |
| GET /investigations/{i}/tests | Engineer | Original evidence offsets and recorded tests |
| GET /investigations/{i}/review | Engineer | Original description, report, verification and decision |
| POST /investigations/{i}/review | Engineer | 201, single immutable approve or reject decision |
| POST /investigations/{i}/releases | Engineer | 202, separate explicit release request |
| GET /releases | Engineer | Newest releases first |
| GET /releases/{r} | Engineer | Revision pair, requesting identity, state and check detail |
| GET /releases/{r}/events | Engineer | Release SSE |
| GET /audit?offset=0 | Engineer | Up to 200 recent audited actions |

Treat record IDs as opaque strings. The ticket receipt ID doubles as the first investigation ID. Always take the run ID from the start response for subsequent attempts. The graph's own investigation ID and tool sandbox IDs are evidence metadata. A ticket can have several independent investigations. Choose the authorized scope explicitly. An intake alone never spends model tokens.

## Example client

Use a second terminal with the same process environment. In PowerShell you can start it with Start-Process powershell before starting the server. In a shell holding an engineer token, use the API independently of Next.js. Replace the ticket with a synthetic report. Read the response state before using evidence.

```powershell
$base = 'http://127.0.0.1:8000'
$headers = @{ Authorization = "Bearer $env:CLIFF_ENGINEER_TOKEN" }
function Get-Cliff($path) {
    Invoke-RestMethod -Headers $headers -Uri "$base$path"
}
function Send-Cliff($path, $payload) {
    Invoke-RestMethod -Headers $headers -Uri "$base$path" -Method Post -ContentType application/json -Body ($payload | ConvertTo-Json -Depth 8)
}
$ticket = Send-Cliff '/tickets' @{ description = 'Checkout rejects the postal code of the first saved address after I add a notebook.' }
$run = Send-Cliff "/tickets/$($ticket.id)/investigations" @{ scope = 'delivery' }
$path = "/investigations/$($run.id)"
Get-Cliff $path
Get-Cliff "$path/evidence"
Get-Cliff "$path/tests"
```

When the investigation reaches awaiting_engineer_review, inspect the complete original report, proposed causes, repairs, risk, baseline observation, validation outputs and exact diff. Treat all rendered text as untrusted. Evidence indexes are zero-based offsets into the tool list. Read tool output as data. Tool success and the HTTP status observed by a tool are separate fields.

```powershell
$review = Get-Cliff "$path/review"
$review | ConvertTo-Json -Depth 12
$change = $review.change
$bound = @{ baseline = $change.baseline; digest = $change.digest; revision = $change.revision; proof = $change.proof }
```

To reject, submit the following decision once. Rejection closes the attempt.

```powershell
Send-Cliff "$path/review" ($bound + @{ decision = 'reject'; comment = 'More regression evidence required.' })
```

For an engineer who has reviewed and accepted all four identifiers and the underlying evidence, use the approval action instead.

```powershell
Send-Cliff "$path/review" ($bound + @{ decision = 'approve'; comment = 'Reviewed against the Mercury baseline.' })
```

Release requires a separate deliberate request. Use the exact binding inspected at review. After an ambiguous timeout, retrieve release history before making another request.

```powershell
$receipt = Send-Cliff "$path/releases" $bound
Get-Cliff "/releases/$($receipt.id)"
Get-Cliff '/audit'
```

The engineer identity and timestamps come from the server. Never send role, status, proof of a claimed pass or an approval flag. The proof covers the stored investigation including the ticket, source evidence, scoped checks and artifact references. Release rechecks the evidence rows and hashes, immutable approval, fixture revision, scoped diff and live pointer. A stale review needs a fresh investigation. Each release claim consumes its run. Failed attempts cannot be blindly retried.

## Streaming and recovery

Subscribe with a streaming fetch, the bearer header and Accept set to text/event-stream. Browser EventSource cannot send a custom Authorization header. Parse SSE framing across arbitrary chunk boundaries. The id is a durable increasing SQLite integer, scoped by the endpoint when replaying. Gaps are normal. The event name is the persisted kind. JSON data includes state, detail, created and terminal. Checkpoint details may contain serialized event JSON. Heartbeat comments arrive after roughly ten seconds idle. Send the last processed ID in Last-Event-ID on reconnect. Missing cursor or zero starts at the beginning. A terminal cursor with no newer activity returns 204. Close the subscription after a terminal event and refresh the resource. Review and release actions can add later events. Subscribe to the release ID for promotion checks. Authentication is evaluated at connection time.

Responses use an error string in a JSON object. Handle 401 for missing credentials, 403 for insufficient capability, 404 for unknown resources, 409 for invalid transitions, unavailable evidence or stale proofs and 422 for invalid bodies. Fetch the current review again on conflicts. Never silently resubmit approval against a changed binding.

SQLite schema version 1 uses PRAGMA user_version. Startup imports the original investigations table in a write transaction, preserves its keys and retains the legacy table. Back up the stopped database before upgrades. New migrations must advance the version sequentially and preserve immutable reviews. Newer schemas fail closed. The demo uses one application process, one investigation lane and one release lane. Avoid reload and multiple workers on a shared file. A restart marks unfinished work interrupted and preserves recorded evidence. Start a new investigation on the ticket after interruption. The operator should inspect cleanup and audit history first.

The live slot serves the trusted pinned fixture plus the exact policy-limited change. Each activation reconstructs one reviewed source module in memory with its pinned HTML. The protected edit grammar, local Git snapshot and controller database are trust anchors. No repository checkout or third-party service receives writes. The executor checks health and executes the authorized Mercury API profile before committing the new live pointer. It restores the previous slot and verifies health on a failed activation. If recovery cannot be verified, stop and inspect the demo. A single durable baseline is supported. After successful promotion, further independent candidates against that baseline are stale. To repeat a demonstration start a new database file after stopping the process. Keep the old database for review. This prototype retains a version pointer, while cart and order data are disposable. A successful review or release here grants no authority outside Mercury.