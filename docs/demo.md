# Demonstrating checkout safely

**Local targets.** The workspace serves the operator UI on 3000. The API owns port 8000 and the active Mercury instance on 8100. See [the operator contract](backend.md). The disposable preview and the evaluation suite each have their own state. Perform checkout only with synthetic data. A shop revision switch resets the disposable cart and orders.

## Local walkthrough without sign-in

From the repository root with the API environment active, create the ignored .venv directory if necessary. Set CLIFF_WALKTHROUGH=1 and run python -m apps.api.demo. In apps/web set NEXT_PUBLIC_CLIFF_LOCAL_PREVIEW=1 and run npm run dev -- --webpack --hostname 127.0.0.1. Open http://127.0.0.1:3000. Stop the production frontend before switching servers.

The walkthrough uses .venv/walkthrough.db. Local visitors share one demo customer. Use fictional requests. The engineering preview can read queues and reply to customers. Engineer-only actions still require authentication. To return to normal access, unset both flags (including any development environment file overrides), clear CLIFF_LOCAL_PREVIEW and CLIFF_DEMO_CHAT and restart both processes.

## Offline walkthrough

Use the developer environment from the [README](../README.md). From the repository root:

```sh
python -m evals.run scripted
python -m pytest -v tests/test_backend.py -k "test_release or test_exact_review_binding"
```

Open the checkout row in the local scripted report. It records the failing baseline, successful candidate checks and review boundary. The supplied edit and label are test inputs. The bad-edit row is a counterexample. It reproduces the same defect and fails candidate validation.

The checkout promotion test separately creates an isolated controller and a local Mercury instance. It uses a test-only evidence record and temporary identities. It probes the original checkout, exercises two independent HTTP actions, observes verification, checks the active source, and replays checkout. The controls lane also injects failure after activation. Neither test uses the operator's persistent slot. The scripted harness, review tests and web fixtures have no path for importing saved approval data into a running server.

To see intake and an actual recorded failure in the browser, leave the three application ports free and run `python -m scripts.browser_check` after building the web workspace. This test deliberately removes inference settings. It never requests promotion.

## Local sign-in

The operator reads generated role values at request time. In a trusted PowerShell session, generate the values in the README. Start a separate API process from that session so it inherits them. In the original session copy one temporary role value directly to the local browser's sign-in dialog using the command below, then clear the clipboard. Disable cloud clipboard sync and history when working with tokens. Skip this helper on a shared computer.

```powershell
$env:CLIFF_ENGINEER_TOKEN | Set-Clipboard
# After pasting in Sign in
Set-Clipboard -Value ''
```

Use the support variable for the intake-only role. Sign out before switching identities. A page reload discards the session token. The local server retains the ticket and activity.

## Provider-enabled operator walkthrough

1. Start with the checkout pin in Git and a new database file. Activate the environment, build the [sandbox image](investigations.md), and supply Gemini configuration privately. Run one controller process. Use different temporary support and engineer tokens. The [API guide](backend.md#start-without-a-frontend) includes startup commands. Launch the web workspace in a second shell. Keep API credentials and model settings out of the web process.
2. At [Mercury](http://127.0.0.1:8100) add the first product to the bag, choose the first saved destination and submit. Look for the shop's postal-code rejection. Record the original [revision](http://127.0.0.1:8100/_revision). A previous verified checkout revision can already pass this test. See reset below.
3. At [New ticket](http://127.0.0.1:3000) submit **I added a Field notebook and picked studio (2000). Checkout keeps asking me for a valid postal code. Depot works.** Set expected behavior to one successful simulated order. Include the reproduction steps. Keep the receipt ID.
4. In a trusted local session sign in as the engineer. A support identity can observe status. Open Inbox, find the ticket, choose the delivery scope, and confirm the investigation. The API returns an investigation ID. Opening the ticket itself causes no inference. If the provider or sandbox cannot initialize, show the recorded error and stop here.
5. Follow the recorded timeline. Inspect the baseline and sandbox ID. The saved-address reproducer should fail with the signature recorded in the profile. Inspect the source reference and cause, then the original and replacement lines. Verify the postal field populated by the saved address matches the checkout validator after the change. A model can propose an incorrect cause or leave the issue unconfirmed. Stop when there is no validated candidate.
6. In Reviews inspect the actual diff and tests. Require the same regression ID, a failing pinned baseline and passing candidate on the same attempt, passing existing tests and a verified change binding. Review risk and remaining gaps. If any evidence is missing, return to the ticket. A rejection closes the attempt.
7. If authorized and satisfied, acknowledge and approve the exact candidate in the review dialog. Observe the approved decision. Mercury still serves the old revision. To promote it locally, inspect the application slot and explicitly open and confirm the separate release dialog. Approval and release are human operations. The API example in [backend.md](backend.md#example-client) shows the request bodies.
8. In Releases follow the release ID to a terminal event. Check health, post-activation replay and candidate source hash. Compare the approved candidate with the hash from port 8100. Then repeat checkout. Verify one new synthetic order. On an ambiguous response inspect release history before retrying.

### Independent replay

Run from root against an idle **local demo** server. The probe resets the in-memory fixture. Save the output with its revision before the investigation and rerun after authorized promotion. The same observation route is used by the controller. No approval token is required for the synthetic storefront.

```powershell
@'
import httpx
from sandbox.manager import PROFILES
from sandbox.engine.worker import observe
with httpx.Client(base_url="http://127.0.0.1:8100", trust_env=False, timeout=5) as shop:
    print(shop.get("/_revision").json())
    spec, before, after = PROFILES["delivery"]
    seen = observe({"spec":spec},shop)
    print(seen)
    if seen == before:
        print("Known Mercury checkout failure reproduced")
    elif all(seen.get(k)==v for k,v in after.items()):
        print("Checkout profile passed")
    else:
        raise SystemExit("Unknown observation. Investigate before proceeding.")
'@ | python
```

Inspect the first two observations in [the delivery profile](../sandbox/manager.py) for the API response details. The failing case has HTTP 422 and zero orders. A verified candidate has HTTP 200 and one order after a clean reset. Match source bytes before attributing any change to Cliff.

## Reset and recovery

- Reset the demo account with `curl.exe -X POST http://127.0.0.1:8100/reset`. This clears simulated shop data only.
- Reset a demonstration by stopping the single controller and choosing a fresh database URL, e.g. `sqlite:///./checkout-next.db`. A service restart on the same file reloads its saved revision. Keep prior records for inspection.
- If a repair fails validation, inspect the failed record and start a new run from the ticket when appropriate. Each run has a new identity and proof.
- A failed activation triggers restoration and health checks. Check both the previous revision and the release history. If restoration fails, stop work and inspect the database and slot. A crash mid-release requires explicit operator inspection. There is no automatic resubmission.
- A separate preview started from apps/demo-app uses its own account and revision. Close it before presenting a release so the audience watches the correct shop.

### Recording a short demo

Show the baseline rejection and source hash, submit the report, show the failed observation, read the exact diff, then compare the candidate test outputs. Pause for the engineer decision. Close with the release outcome, source hash and second checkout. If the environment is offline, identify the browser intake as a real failure-path run and the isolated API fixture as a separate controller test. Keep test watermarks visible. Omit sign-in, the terminal environment and any real provider content from recordings.
