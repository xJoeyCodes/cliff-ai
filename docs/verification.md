# Verification and troubleshooting

Use a fresh checkout from the root. Keep the [pinned baseline](../scripts/mercury.rev) in Git. A shallow ZIP is missing required objects. Windows examples use PowerShell, Python 3.13 and Node 22. The CI reference is [check.yml](../.github/workflows/check.yml).

## Local checks

Activate the clean development environment from the [README](../README.md). The first group runs without browser, daemon or provider access.

```sh
python scripts/check.py
python -m evals.run scripted
python -m evals.run controls
```

The Python script checks Ruff lint, formatting, pytest and the legacy unittest fixture. The opt-in Docker test is skipped by default. The controller report includes temporary-process paths. Keep it in the ignored output directory. Use [the evaluation protocol](evaluation.md) to interpret the checkout, price, preference and risk controls.

Stop web development first. In apps/web:

```sh
npm ci
npm run lint
npm run build
npx tsc --noEmit
npx playwright install chromium
npm test -- --workers=1
npx playwright test --config=mercury.config.ts
```

Keep the Python environment active for the Mercury storefront server. Its local browser run starts a separate disposable preview. To use an installed Windows browser, set `$env:PLAYWRIGHT_CHANNEL='msedge'` before invoking tests. Stop all three demo listeners before the operator test. From the repository root:

```sh
python -m scripts.browser_check
```

That smoke test uses an isolated SQLite file and temporary in-memory bearer values. It checks intake, authenticated search, investigation launch, failure, stream replay after refresh, role restrictions and Mercury history. The browser asserts a missing-provider outcome. It proves the failure path with real HTTP. The browser's read-only review fixtures exercise interaction with controlled responses. Neither kind of browser check can promote a proposal.

### Linux containers

From root with Linux Docker and Compose v2, a full pin and a trusted local daemon:

```sh
docker compose config --quiet
docker compose run --rm --build sandbox
CLIFF_DOCKER_TEST=1 python -m pytest -q tests/test_docker_mercury.py
python -m evals.run scripted-docker
```

In PowerShell use `$env:CLIFF_DOCKER_TEST='1'` before that pytest command. The Docker integration builds the Mercury worker. Alternatively call the image builder in [the investigator guide](investigations.md). Compose serves the small fixture smoke check. The worker is a separate image used by the controller. Only the approved shop source and fixed data cross the case boundary. The pin and repository stay on the operator side. Review the container image and worker when dependencies change. GitHub-hosted Linux CI is configured to run these steps. Its remote outcome is unavailable locally.

## Common failures

| Symptom | What to check |
| --- | --- |
| Git object or fixture missing | Check `git cat-file -e "$(Get-Content scripts/mercury.rev)^{commit}"` and the revision pin. Fetch the project's missing history from your authorized remote or use a full checkout. Never replace the baseline with HEAD to fix setup. |
| Active version or SQLite lock error | Stop duplicate processes. Use one API worker, a writable local database and the same Git pin. Open a new demonstration DB for a clean baseline. |
| Import errors or pip conflicts | Use the Python interpreter in the fresh environment. Run `python -m pip check`. An unrelated installed langchain package conflicted with the shared test environment. Avoid installing this project over a general AI environment. |
| Next starts but records are unavailable | Check the API on 8000 and port availability. Next's same-origin /api rewrite forwards to 127.0.0.1:8000. A new browser session needs sign-in again. |
| 401 or 403 | Check the bearer, role, distinctness and minimum token length. Generate new local credentials before startup. Support can submit and inspect ticket status. Only engineers can inspect full evidence and act on changes. |
| 409 at decision or release | Refresh the record. Check the inspected binding, active revision, current stage, prior claim, test evidence and rollback state. A new revision requires a new investigation. |
| Provider configuration failure | Set both model settings on the controller process and restart. A paid provider run also needs a ready trusted sandbox. The browser smoke intentionally clears inference configuration. |
| Container unavailable or startup deadline | Confirm a local Linux daemon and review `docker info`. Rebuild the case image for the pinned revision. Inspect any interrupted cleanup by matching the exact disposable names in the manager. |
| Web server port already occupied | Stop the specific development process using the port. Browser tests start their own servers. After an interrupted Windows run, inspect the exact remaining loopback listener and process before closing it. |
| Confirmation actions extend past the viewport | Use the scrollable sheet, Tab to each action and Escape to dismiss. At phone widths the digest panel wraps and action labels shorten. |
| Network or certificate failure during dependency installation | Verify the configured registry, corporate trust chain and local certificate store. Keep TLS verification enabled. Use the lockfile with an authorized registry and rerun the audit. |
| No checkout activation after passing offline checks | Scripted investigations stay simulated. Controller integration uses a temporary database. Use a separately validated, genuine investigation in the workspace to request review. |

## What ran locally

| Lane | Result |
| --- | --- |
| Ruff and Python tests | Lint and formatting passed. 49 pytest checks passed, one opt-in Docker test skipped. One legacy unittest passed. |
| API and approval controls | 16 passed. This subset overlaps the Python checks. |
| Scripted investigation controller | 9/9 intended outcomes. See [the raw scores](results/scripted.json). |
| Web production build, TypeScript and ESLint | Passed. Four unreferenced motion packages were removed from the lock and the direct usage removed from the workspace. The installed modules were reused. The lock's top-level dependency tree was checked with `npm ls --package-lock-only --depth=0`. A clean install remains a CI check. |
| Playwright | Six web tests, one independent Mercury purchase and one controller-backed intake/replay smoke passed in Edge. |
| Sandbox builds, Docker replay, live model | Docker executable unavailable. Provider configuration missing. Neither blocked lane has scored trials. |
| Advisory tooling | See [the security review](security.md). |

The backend emitted dependency deprecation warnings. An initial run on a busy host initially timed out waiting for a synthetic review. Batching pinned Git object reads and moving immutable fixture initialization outside the test's asynchronous worker deadline resolved the observed failure. The original wait and all release assertions remain. Diagnose similar timeouts by checking Git access, the worker event stream and test fixtures individually.
