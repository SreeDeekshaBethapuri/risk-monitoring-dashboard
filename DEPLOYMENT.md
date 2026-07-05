# Staging Deployment Checklist

Scope: get the current landing page running online against **synthetic
data only**, for testing purposes. Not a production/real-patient
deployment — see "Known gaps" at the bottom.

## 1. Data

- [ ] Confirm the target database is a fresh/staging instance, not
      anything containing real or confidential data.
- [ ] Confirm nobody has pointed `DATABASE_URL` at a production database.

## 2. Environment variables

- [ ] Copy `.env.example` → `.env` at the repo root and fill in values
      (see [Environment variables](#environment-variables) below).
- [ ] `FRONTEND_ORIGIN` (backend) matches the exact URL the frontend is
      served from (scheme + host + port). Wrong value = CORS failures.
- [ ] `NEXT_PUBLIC_API_BASE_URL` (frontend) matches the exact URL the
      backend is reachable at from the browser. This is **baked in at
      Docker build time**, not read at container start — if it's wrong,
      rebuild the frontend image, don't just restart the container.
- [ ] No `.env` files (only `.env.example`) are committed or baked into
      an image layer.

## 3. Build and start

```
docker compose build
docker compose up -d postgres
# wait for postgres to report healthy:
docker compose ps
```

## 4. Database setup (synthetic only)

Run from `backend/`, or via `docker compose exec backend <script>` once
the backend container is up:

```
DATABASE_URL=... scripts/run_migrations.sh
DATABASE_URL=... scripts/run_seed.sh
DATABASE_URL=... scripts/refresh_landing.sh
DATABASE_URL=... scripts/refresh_hover.sh
```

Or all four in one go for a fresh database: `scripts/bootstrap_staging.sh`.

- [ ] Migrations applied without error.
- [ ] Seed inserted the 5 synthetic patients (`seed_synthetic_landing_data.sql`)
      — confirm no real names/IDs were substituted anywhere.
- [ ] Both refresh scripts completed.

## 5. Start the app

```
docker compose up -d backend frontend
```

- [ ] `curl <backend-url>/health` → `{"status":"ok"}`
- [ ] `curl "<backend-url>/api/dashboard/landing?role=clinician"` → `status: "ok"`,
      `patients` populated with `Synthetic Patient N` labels.
- [ ] Frontend `/dashboard` loads, table renders, hover/click tooltips work.
- [ ] Browser devtools: confirm requests only go to `/api/dashboard/landing`
      and `/api/dashboard/landing/hover` — no calls to any other host.

## 6. Access control

- [ ] This app has **no authentication**. Before making the staging URL
      reachable by anyone other than the team testing it, restrict access
      at the hosting/network layer instead (IP allowlist, hosting
      provider's basic-auth gate, VPN-only, unlisted URL, etc.) — do not
      add real auth into the app for this pass; see "Known gaps" below.
- [ ] Confirm the staging URL isn't linked from anywhere public /
      isn't indexed by search engines (e.g. `robots.txt` / hosting
      provider's "disable indexing" setting).

## 7. Post-deploy smoke test

- [ ] Load `/dashboard`, switch window/risk/source filters, confirm the
      table updates.
- [ ] Switch the role pill (Clinician / Research Ops), confirm the
      Action column's buttons change accordingly.
- [ ] Hover a metric cell, confirm the tooltip populates (not "No trend
      data available.") for at least one metric.
- [ ] Confirm no browser console errors.

---

## Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | backend | Postgres connection string, e.g. `postgresql://user:pass@host:5432/dbname`. In `docker compose`, this is built automatically from `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` (root `.env.example`) pointed at the `postgres` service — set it directly only when running the backend outside compose. |
| `FRONTEND_ORIGIN` | backend | Allowed CORS origin for the frontend. Must exactly match the frontend's URL (scheme+host+port). |
| `NEXT_PUBLIC_API_BASE_URL` | frontend | Base URL the browser uses to call the backend API. Inlined into the client bundle at **build time** — changing it requires rebuilding the frontend image, not just restarting the container. |

Full per-service documentation: `backend/.env.example`, `frontend/.env.example`.

## Known gaps (intentionally out of scope for this pass)

- No authentication/authorization — anyone who can reach the URL can
  use it as any role. Mitigate via network/hosting-level access
  control (see checklist item 6), not app changes.
- No patient detail page.
- `ward` is always `null` (not in the schema yet).
- Real ingestion pipelines don't exist — the only data path is the
  synthetic seed script.
