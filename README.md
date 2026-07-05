# Risk Monitoring Dashboard

MVP risk monitoring dashboard for clinician and research_ops roles.

## Structure

- `frontend/` — Next.js App Router + TypeScript + Tailwind
- `backend/` — FastAPI + PostgreSQL
- `prototype/` — visual reference HTML (not wired up yet)

## Local development

### Backend

```
cd backend
python -m venv .venv        # if not already created
.venv\Scripts\activate       # Windows
pip install -r requirements-dev.txt   # requirements.txt for a runtime-only install
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

Backend runs at http://localhost:8000. Check http://localhost:8000/health.

### Frontend

```
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Frontend runs at http://localhost:3000.

## Environment variables

- `backend/.env.example` — `DATABASE_URL`, `FRONTEND_ORIGIN`
- `frontend/.env.example` — `NEXT_PUBLIC_API_BASE_URL`

## Database (landing page schema)

All SQL lives under `backend/app/sql/`: `migrations/`, `seeds/`, `refresh/`.
Layered as `app` (identity/operational), `raw` (ingestion landing zone),
`derived` (facts + dashboard snapshots), `ops` (job/refresh bookkeeping).
Seed data is synthetic only — no real patient data.

### 1. Create a local dev database

```
createdb risk_monitoring_dev
```

Point `DATABASE_URL` in `backend/.env` at it, e.g.:

```
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/risk_monitoring_dev
```

### 2. Run migrations

Using the wrapper script (bash; works in git-bash on Windows too):

```
cd backend
DATABASE_URL="$DATABASE_URL" scripts/run_migrations.sh
```

Or run each file in order directly:

```
cd backend
for f in app/sql/migrations/*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
```

PowerShell equivalent:

```
cd backend
Get-ChildItem app\sql\migrations\*.sql | Sort-Object Name | ForEach-Object {
  psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f $_.FullName
}
```

### 3. Run the synthetic seed

```
cd backend
DATABASE_URL="$DATABASE_URL" scripts/run_seed.sh
```

Equivalent direct command:

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/seeds/seed_synthetic_landing_data.sql
```

Inserts 5 synthetic patient devices with generated (non-real) measurement,
symptom, and risk score facts.

### 4. Run the refresh scripts

```
cd backend
DATABASE_URL="$DATABASE_URL" scripts/refresh_landing.sh
DATABASE_URL="$DATABASE_URL" scripts/refresh_hover.sh
```

Equivalent direct commands:

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/refresh/refresh_dashboard_landing_snapshot.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f app/sql/refresh/refresh_dashboard_metric_hover_snapshot.sql
```

Populates `derived.dashboard_landing_snapshot` and
`derived.dashboard_metric_hover_snapshot` for all supported windows
(`latest_6h/12h/24h/72h_patient_relative`, `latest_7d/14d_patient_relative`,
`all_patient_relative`). Safe to re-run — both upsert.

Or run migrations + seed + both refreshes in one go on a fresh database:
`DATABASE_URL="$DATABASE_URL" scripts/bootstrap_staging.sh`.

### 5. Test `/api/dashboard/landing`

`/api/dashboard/landing` reads only from `derived.v_landing_with_ack`
(never `raw.*` or live `*_facts`). `/api/dashboard/landing/hover` reads
only from `derived.dashboard_metric_hover_snapshot`. Both return
`patients: []` / `status: "not_found"` with a message telling you to run
the refresh scripts if the snapshot is empty — never mock data.

```
cd backend
uvicorn app.main:app --reload --port 8000
```

Landing — role is required, everything else has defaults:

```
curl "http://localhost:8000/api/dashboard/landing?role=clinician"
curl "http://localhost:8000/api/dashboard/landing?role=research_ops&window=7d"
curl "http://localhost:8000/api/dashboard/landing?role=clinician&risk=critical"
curl "http://localhost:8000/api/dashboard/landing?role=clinician&search=Synthetic"
curl "http://localhost:8000/api/dashboard/landing?role=clinician&sort=name"
curl "http://localhost:8000/api/dashboard/landing?role=research_ops&source=fitbit"
```

Hover — `patient_device_id` (bigint) and `metric_key` are required:

```
curl "http://localhost:8000/api/dashboard/landing/hover?patient_device_id=1&metric_key=hr"
curl "http://localhost:8000/api/dashboard/landing/hover?patient_device_id=1&metric_key=steps&window=7d"
```

### 6. Run backend tests

```
cd backend
pytest tests/ -v
```

Covers: valid/empty landing requests, risk filter, search filter, risk
sort, clinician vs research_ops action flags, valid/missing hover
requests. All DB access is mocked — no database connection required to
run the suite.

## Docker / staging deployment

```
cp .env.example .env   # fill in values, see DEPLOYMENT.md
docker compose build
docker compose up -d postgres
# once postgres is healthy:
docker compose up -d backend frontend
```

Then run the database setup scripts from [step 2–4](#2-run-migrations)
above against the compose Postgres (`localhost:5432` by default), or via
`docker compose exec backend scripts/bootstrap_staging.sh` for a fresh
database.

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for the full staging checklist
(env vars, access control, smoke test). Synthetic data only — this repo
has no real patient data anywhere and the compose setup isn't meant to
hold any.

## Environment variables (Docker / compose)

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | backend | Postgres connection string. Under compose, built automatically from `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB`. |
| `FRONTEND_ORIGIN` | backend | CORS: must match the frontend's actual URL. |
| `NEXT_PUBLIC_API_BASE_URL` | frontend | Backend URL the browser calls. Baked in at **build time** — rebuild the frontend image if it changes. |

Full details in `DEPLOYMENT.md`; per-service defaults in
`backend/.env.example` and `frontend/.env.example`.

## Status

Landing-page database schema (migrations, synthetic seed, refresh
scripts) is in place, and `/api/dashboard/landing` +
`/api/dashboard/landing/hover` read from it directly (via
`derived.v_landing_with_ack` / `derived.dashboard_metric_hover_snapshot`),
including per-metric severity/trend, itemized symptom buckets, and risk
trend — all precomputed at refresh time, not live. The old generic
`SCHEMA_*` env-var mapping was removed — see
`backend/docs/dashboard_schema_mapping_template.md` for why. Known gaps:
`ward` isn't in the schema yet (returned as `null`). No real patient data
anywhere. No patient detail page yet. No authentication — see
`DEPLOYMENT.md` for how to gate a staging deployment without adding auth
to the app itself.
