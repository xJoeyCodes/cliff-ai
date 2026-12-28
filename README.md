hi
# Cliff

Local technical support prototype. Submit a defect, retrieve its persisted state over SSE and exercise triage offline in tests. Automated repair and release are future phases.

## Development

Use Python 3.13, Node 22 and npm 11. In PowerShell from the repository root run

```powershell
python -m venv .venv/dev
.venv/dev/Scripts/Activate.ps1
python -m pip install -r apps/api/requirements.txt
python scripts/check.py
python -m uvicorn apps.api.main:app --reload --host 127.0.0.1
```

On Unix activate with `source .venv/dev/bin/activate`. Open http://127.0.0.1:8000/health or /docs. SQLite creates cliff.db in the working directory. Export overrides from .env.example in the API process environment. Gemini settings are optional for the offline demo. Use a trusted provider URL and keep keys server-side.

In a second terminal run

```sh
cd apps/web
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open http://127.0.0.1:3000 and submit synthetic data. Use the returned ID with `curl -N http://127.0.0.1:8000/investigations/ID/events`. Stop the development web server before running `npm run lint`, `npm run build`, `npx playwright install chromium` and `npm test` in apps/web. Format with `npm run format` and from root `python -m ruff format apps/api packages tests scripts apps/demo-app`.

## Layout

- apps/web serves Next.js. apps/api owns HTTP, persistence, triage and release eligibility.
- packages/contracts contains canonical Pydantic records. FastAPI exposes the HTTP schema at /openapi.json.
- apps/demo-app is a small Python fixture. Run `docker compose run --rm --build sandbox` from root with Docker Compose v2. Only the fixture runs in Docker so local reload and database access stay simple.
- tests holds backend checks. Browser tests live with their npm dependencies. evals contains example classification cases for future evaluation.
- scripts contains cross-platform Python checks. See [architecture](docs/architecture.md), [design system](docs/design-system.md) and [contributor rules](AGENTS.md).

See [Mercury](docs/mercury.md) for the independent shop, snapshot and test commands.

[Run a scoped investigation and read its evidence bundle](docs/investigations.md)
