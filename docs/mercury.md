# Mercury Supply

One fictional shopper shares an in-memory bag and preferences across tabs. Use a single worker on loopback. Both saved destinations are fixed fixtures. Search is for product names only. Checkout needs a nonempty bag and never charges money.

From apps/demo-app in an activated Python 3.13 environment:

    python -m pip install -r requirements.txt
    python -m pytest -q
    python -m uvicorn shop:app --port 8100

Visit http://127.0.0.1:8100. Startup seeds the catalogue and addresses. Reseed the demo account with curl.exe -X POST http://127.0.0.1:8100/reset or restart. Reset clears all simulated orders and bag contents.

From apps/web with the Python environment active run npm ci, npx playwright install chromium and npx playwright test --config mercury.config.ts. This launches a fresh server on 8101. Set PLAYWRIGHT_CHANNEL=msedge for installed Edge.

## Disposable investigation

From root run python scripts/mercury.py. The full commit in scripts/mercury.rev pins the source independently of working tree changes. Each execution exports five files into a fresh temporary directory without history. Give the investigator only that directory. Keep evaluation data, Git, credentials and container management on the trusted host. Discard the copy after use. Dependencies are directly pinned but transitive versions and the base image tag can drift.

Build from the exported directory with docker build -t mercury-case . and run:

    docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 192m --pids-limit 48 mercury-case python -B -m pytest -p no:cacheprovider -q

For independent local preview use docker run --rm -p 127.0.0.1:8102:8100 mercury-case. From the repository root run python evals/mercury/checks.py http://127.0.0.1:8102 against that disposable instance only. It resets state and returns nonzero for any outstanding defect. The evaluator owns cases.json and passes only ticket text to future triage. Only investigate cases qualify for further diagnosis. Clarification and expected behavior stop before edits.