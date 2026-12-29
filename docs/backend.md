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

The service reads the environment of the process. The example environment file documents variable names. Use two distinct bearer values of at least 16 characters. Missing or ambiguous values disable that identity. Use `Authorization: Bearer <value>`. Keep credentials in a trusted loopback operator client. Never place them in tickets, query strings, model context or frontend bundles. The loopback workspace forwards bearer headers through Next.js. Tokens stay in browser memory until sign-out or reload. Bearer tokens are local demo credentials and travel over loopback HTTP.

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
## Browser exercise

Start the local demo in one terminal. In another terminal run npm ci and npm run dev from apps/web. Navigate to http://127.0.0.1:3000 and sign in with the local operator bearer. Support can search intake and view status. Engineers can request investigations, view protected evidence, and take review and release actions.

The frontend uses three additional read contracts. GET /session returns the user's capability and the scopes available to that identity. GET /investigations/{key}/report reads the latest trusted snapshot for engineers, including runs without a candidate. HTTP 409 indicates that no snapshot has been stored. GET /mercury reads the trusted local application slot, including its current revision, baseline, readiness and release contention. All three leave server permissions and approval checks intact.

GET /tickets accepts offset, q and queue. The queue can be all, investigations or reviews. The API returns ticket histories in a bounded second query. Search matches literal description text, ticket ID or run ID and escapes SQL wildcard characters. The frontend uses separate URLs for tickets, investigations, reviews and deployment receipts.

For the isolated smoke exercise install the Python and browser dependencies described above, stop the servers on ports 3000, 8000 and 8100, and run npm run build in apps/web. Return to the repository root and run the following in the activated Python environment.

    python -m scripts.browser_check

This script uses a disposable SQLite database and temporary demo tokens. It removes provider settings from the operator child process. It performs real ticket submission, search, investigation launch, activity replay and access checks in a browser. It checks the actual source revision and initial release history. The expected failure case has no valid candidate. It cannot approve or deploy anything. Browser inspection screenshots are disposable test output. Run the test with a clean local environment and free loopback ports.

### Manual acceptance with the provider enabled

1. Build the pinned sandbox image and configure the provider as described above. Start the demo and web app with a new local database. Keep the engineer token available only to the authorized reviewer.
2. Submit a synthetic checkout issue with reproduction steps. Open the saved ticket, select the relevant scope, confirm and follow the activity. Refresh and reauthenticate to check the saved evidence. If configuration, reproduction or validation fails, use the recorded outcome. An incomplete run has no release path.
3. When ready, open Reviews. Check the original request, cause citations, exact diff, risk, original assertion failure, candidate reproducer and existing suite. Verify the revision and proof match the change you intend to approve.
4. Only the authorized engineer should confirm approval or rejection. After approval, inspect Mercury and make an independent decision about a local release. Check the release activity, regression detail and source hash. Compare the active version against the candidate and verify checkout in the local shop. Keep failures and rollbacks in the release history.

## Temporary local preview

Start the loopback demo with CLIFF_LOCAL_PREVIEW=1 and Next dev with NEXT_PUBLIC_CLIFF_LOCAL_PREVIEW=1. Use synthetic records only. Anyone on this machine can browse ticket descriptions, investigation status, review queues and release history in this mode. The public preview marker grants no engineer commands, private evidence or audit trail. Settings retains optional engineer sign-in. Remove both flags and restart for standard authentication.

## Mercury checkout readiness

From the repo root with the development Python environment activated, run:

    python -m scripts.checkout --baseline-only
    python -m scripts.checkout --build

The first command uses a temporary copy of the trusted pin. Studio must return 422 with zero orders and Depot must return 200 with one order after a reset. The second requires a local Linux Docker engine, builds the reviewed runner, requires browser evidence and checks that the frozen regression fails on the pinned source with the expected observations. Omit --build to use an existing image. Neither command approves or deploys a candidate.

Optional --provider checks Gemini model metadata over TLS. It reads only GEMINI_API_KEY and GEMINI_MODEL from the ignored .env, with process variables taking precedence. This check sends no source or ticket. Full investigations may send code observations to the provider. Obtain authorization before enabling those runs. The API reads credentials separately from its process environment.
