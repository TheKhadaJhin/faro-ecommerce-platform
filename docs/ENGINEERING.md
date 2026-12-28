# Engineering notes

[Overview](../README.md) · [Guía en español](ES.md) · [API after startup](http://127.0.0.1:8000/docs)

## Local alternatives

Use Python 3.12 in an activated virtual environment and Node.js 24. The packaged build can skip the first line when `web/dist/index.html` is present. The API serves the compiled app and defaults to a local SQLite file. Use the same hostname in the browser for the app and Swagger.

```sh
(cd web && npm ci && npm run build)
python -m pip install -r requirements.txt
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

For live editing, run `npm run dev` from `web/` in a second terminal. Vite forwards /api to port 8000. Production-style builds run the TypeScript checker first. Docker Compose builds from the sources even if the archive includes compiled assets.

## Architecture

```mermaid
flowchart LR
  Browser["React · TypeScript · Tailwind"] -->|Same origin| API["FastAPI · Pydantic"]
  API -->|Preview and validate| Sheets["CSV · TSV · openpyxl"]
  API -->|One transaction per mutation| SQL["SQLAlchemy"]
  SQL --> PG[(PostgreSQL 16)]
  SQL --> Lite[(SQLite alternative)]
```

```mermaid
erDiagram
  WORKSPACES ||--o{ PRODUCTS : contains
  WORKSPACES ||--o{ ORDERS : receives
  WORKSPACES ||--o{ EVENTS : records
  WORKSPACES {
    string id PK
    int version
    string role
    datetime expires
  }
  PRODUCTS {
    string owner PK,FK
    string sku PK
    string name
    string category
    int price
    int stock
  }
  ORDERS {
    string owner PK,FK
    int number PK
    date created
    date paid
    string stage
    json lines
    bigint total
    json options
  }
  EVENTS {
    string owner PK,FK
    int revision PK
    datetime at
    string actor
    string action
    string target
    json changes
  }
```

Each browser cookie identifies a workspace through a stored token digest. Each mutation first increments the expected workspace version in a conditional UPDATE. Exactly one writer can advance a given version. Errors roll back both the data and the version. A stale tab receives HTTP 409 and must reload. This trades write throughput for a simple, reproducible demo.

Orders keep line snapshots with price and quantity so historical totals survive edits and deletions. Available stock is net of pending reservations. A cancellation restores it once. Pending items cannot be deleted. The API returns the allowed transitions to the UI. Payment uses the Buenos Aires calendar day (UTC−03). Activity stores role, time, action and changes. The UI requests the latest 100 entries. Reset clears previous events.

```mermaid
stateDiagram-v2
  [*] --> pending : reserve stock
  pending --> cancelled : release stock
  pending --> paid : set payment date
  paid --> packing
  packing --> delivered
```

## API walkthrough

Send `X-Faro: 1` on POST, PUT and DELETE. Keep the cookie. For all changes after session creation, send the current `version` from state as `X-Version`. Preview is read-only and skips this version check. Use Swagger or the example below.

```sh
base=http://127.0.0.1:8000
jar=$(mktemp)
curl -fsS -c "$jar" -X POST -H 'X-Faro: 1' "$base/api/session"
curl -fsS -b "$jar" "$base/api/state" | python -c 'import json,sys;print(json.load(sys.stdin)["version"])'
curl -fsS -b "$jar" -H 'X-Faro: 1' -F file=@examples/duplicate.csv "$base/api/preview"
rm "$jar"
```

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health, /docs, /openapi.json | Liveness, Swagger UI and schema |
| POST | /api/session, /api/role | Start or resume, select role |
| GET | /api/state | Role-filtered orders, catalog, activity and version |
| PUT / DELETE | /api/product, /api/product/{sku} | Admin upsert or removal |
| GET | /api/export/{fmt} | Admin or operator download of csv, xlsx or sample |
| POST | /api/preview, /api/import | Admin validation or atomic write using the uploaded file |
| POST | /api/undo/{revision} | Reverse the latest import until another data change |
| GET | /api/events/{revision} | Inspect changes as operator or admin |
| POST | /api/orders | Calculate total and reserve stock |
| POST | /api/orders/{number}/{stage} | Apply a permitted transition |
| POST | /api/reset | Admin resets this workspace only |

### Import contract

One worksheet, at most 1,000,000 bytes, 500 data rows and 500 final products. Use XLSX, UTF-8 CSV with commas or semicolons, or tab-separated cells. Include headers in this order.

```csv
sku;name;category;price;stock
DEMO-1;Aurora;audio;41000;8
```

Existing SKUs can use `sku;price;stock`. Codes are normalized to uppercase. Use categories audio, keyboard, display or mouse. Integer ARS prices range from 1 to 99,999,999. Available inventory replaces the previous quantity. Available plus reserved cannot exceed 9,999,999. The server revalidates on commit. Duplicate codes and formula prices block the whole upload.

## Verification

```sh
python -m pip install -r requirements-dev.txt
python -m playwright install chromium
python -m pytest tests/test_api.py -q --cov=api --cov-report=term-missing
python -m pytest tests/test_browser.py -q
```

Build the UI first. API tests create temporary SQLite data unless TEST_DATABASE_URL points to a dedicated disposable PostgreSQL database. Never point tests at a live database. Browser tests use a separate temporary SQLite app and Chromium. Set CHROMIUM_PATH for an existing Chromium executable. The [CI workflow](../.github/workflows/ci.yml) runs both database configurations and checks a 95% API statement coverage threshold.

| Scenario | Expected result |
| --- | --- |
| Apply the 500-row workbook, inspect and undo | 491 new products, 9 updates, then the original 9 restored |
| Alter the last price to a formula or add a 501st row | No partial changes |
| Two simultaneous checkouts for the last three units | One commit, one conflict, zero available |
| Edit AU-05 to 99,999 units and cancel #1258 twice | 100,000 units, second cancellation rejected, exports still import |
| Increase and decrease cart quantity and reopen | All options persist through checkout |
| Pay yesterday's order #1248 today | Only today's daily amount changes |
| Edit filtered catalog, switch role and language | Search persists on save, protected actions disappear |
| Inspect all five pages at 320, 390, 768, 1100 and 1440 px | No horizontal page overflow |

Local run for this release recorded 28 API tests passing on each database and 4 Chromium scenarios passing on both the local API and the static Pages build. The API suite covered 410 of 414 Python statements (99% rounded). This metric excludes frontend code. GitHub Actions passed on the initial release. The [interactive demo](https://thekhadajhin.github.io/faro-ecommerce-platform/) is hosted on GitHub Pages. The full application runs locally. Firefox and Safari remain unverified.

## Hosting

- GitHub Pages serves the interactive React build from /docs. It uses a tab-local adapter, sessionStorage and generated synthetic data. The browser handles the sample spreadsheet, plain CSV/TSV and simple single-sheet XLSX files. Use the full app for server validation, transactional writes and PostgreSQL. The screenshot tour is at [tour.html](https://thekhadajhin.github.io/faro-ecommerce-platform/tour.html).
- To rebuild the public client install requirements-dev.txt, run `npm ci` in web, then run `python build_pages.py` at the root. Commit the generated docs assets with the sources. The script uses a temporary SQLite database. Keep the standard web build for local FastAPI use.
- Compose binds the app to loopback. The sample database password is local-only. For a fresh deployment set a private URL-safe DB_PASSWORD, use HTTPS with FARO_HTTPS=1, limit request sizes and rates at the reverse proxy, and configure session cleanup. Expired workspaces are purged on startup. Each new session creates its own dataset.
- Set both FARO_ADMIN_PASSWORD and FARO_OPERATOR_PASSWORD before first startup on a clean database for optional role passwords. The admin setting activates this mode. New sessions start as customers. Previously issued sessions retain their role until expiry. Shared role passwords are for demonstrations. A real shop would need separate authenticated accounts, ownership checks, migrations, backups, monitoring and verified payment events.
- The app bundles fonts, icons and scripts locally. FastAPI's optional Swagger and ReDoc pages fetch third-party assets. Review [third-party notices](../THIRD-PARTY.txt). The demo has no payment processor, shipping API, email service or analytics tracker.
