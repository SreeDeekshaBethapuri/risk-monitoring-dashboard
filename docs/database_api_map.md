# Database ↔ API Map

Source of truth for how the landing dashboard's data actually flows:
schema → tables/views → refresh pipeline → API endpoints. Reflects the
committed state of `backend/app/sql/` and `backend/app/services/` at
the time of writing. Documentation only — nothing here changes
behavior, schema, or data.

All data in every environment described here is synthetic
(`backend/app/sql/seeds/seed_synthetic_landing_data.sql`). No real
patient data exists anywhere in this project.

## 1. Schemas

Defined in `backend/app/sql/migrations/001_create_schemas.sql`.

| Schema | Purpose |
|---|---|
| `app` | Identity and operational data: who patients/devices are, who the users are, who's assigned to whom, acknowledgment/comment history. |
| `raw` | Ingestion landing zone — one table per external source, shaped close to however that source delivers data. **Never read by the API.** Nothing currently writes to `raw.*` outside of a hypothetical future ingestion pipeline; the synthetic seed inserts directly into `derived.*_facts` instead. |
| `derived` | Normalized fact tables + the precomputed dashboard snapshot tables + the views/functions the API actually reads. |
| `ops` | Bookkeeping for the refresh jobs: run history and last-refresh state per snapshot/window. |

## 2–4. Tables and views used by the landing dashboard

"Used by the landing dashboard" means reachable from
`GET /api/dashboard/landing` or `GET /api/dashboard/landing/hover`,
directly or through a view. Tables that exist in the schema but aren't
on that path are listed at the end of each schema's section for
completeness, marked **not used by landing**.

### `app` schema

#### `app.patient_devices` — canonical patient identity

The root of everything else. `patient_device_id` is referenced by every
fact table, both snapshot tables, and the acknowledgment log.

| Column | Type | Notes |
|---|---|---|
| `patient_device_id` | `BIGSERIAL PK` | **Not a UUID.** See [troubleshooting §4](#4-wrong-patient_device_id-type). |
| `patient_label` | `TEXT` | De-identified display label (e.g. "Synthetic Patient 1") — never a real name. |
| `device_external_id`, `device_type` | `TEXT` | Free text, informational. |
| `status` | `TEXT` | `active` / `inactive`. |
| `enrolled_at`, `created_at`, `updated_at` | `TIMESTAMPTZ` | |

`ward` does **not** exist on this table yet — the API's `ward` field is
always `null` until a migration adds it.

#### `app.patient_device_acknowledgments` — ack/comment event log

Append-only. Each acknowledgment or comment is a new row, not an
update — "current" state is derived, not stored directly. This is
deliberately kept **outside** the snapshot/refresh pipeline so
acknowledgments show up immediately, not after the next refresh run.

| Column | Type | Notes |
|---|---|---|
| `ack_id` | `BIGSERIAL PK` | |
| `patient_device_id` | `BIGINT FK → app.patient_devices` | |
| `ack_status` | `TEXT` | `unacknowledged` / `acknowledged` / `resolved`. |
| `acknowledged_by` | `BIGINT FK → app.users` | Nullable. |
| `acknowledged_at`, `comment`, `created_at` | | |

#### `app.v_current_acknowledgments` (view)

`DISTINCT ON (patient_device_id) ... ORDER BY patient_device_id, created_at DESC`
over the table above — the latest ack event per patient. This is what
gets live-joined into the landing read path.

#### Not used by landing: `app.users`, `app.patient_assignments`

Exist for future auth/care-team-assignment features. No current
endpoint reads either.

### `raw` schema — not used by landing

`raw.vitalstream_raw`, `raw.fitbit_raw`, `raw.survey_raw`,
`raw.model_output_raw`. Landing-zone tables shaped per-source
(`metric_key`/`metric_value`/`observed_at` + a `source_payload JSONB`
for whatever the source actually sent). Nothing in this repo currently
writes to them — the synthetic seed inserts straight into
`derived.*_facts`, skipping this layer entirely. They exist to show
where a real ingestion pipeline would land data before normalization.

### `derived` schema

#### Fact tables

One row per observation. All three share the same shape: FK to
`app.patient_devices`, a key/value pair, `observed_at`.

| Table | Key column | Value column | Notes |
|---|---|---|---|
| `derived.measurement_facts` | `metric_key` | `metric_value NUMERIC` | `metric_key` ∈ `hr, sys_bp, dia_bp, map, rr, co, steps, sleep_hours`. `source` column records `vitalstream` or `fitbit`. |
| `derived.symptom_facts` | `symptom_key` | `symptom_score NUMERIC` | Seed uses `fatigue, dyspnea, pain, dizziness`; not a fixed enum. |
| `derived.risk_score_facts` | — | `risk_score NUMERIC`, `risk_level TEXT` | `risk_level` here is the **3-tier** `low/medium/high` domain (`CHECK` constraint) — see the note under the snapshot table below about the 5-tier API value being a different thing computed in Python. `model_name` records which model produced it. |

None of these are queried live by either API endpoint — only by the
refresh scripts.

#### `derived.v_patient_anchor_times` (view)

```sql
SELECT patient_device_id, MAX(observed_at) AS anchor_observed_at
FROM (measurement_facts UNION ALL symptom_facts UNION ALL risk_score_facts)
GROUP BY patient_device_id
```

The most recent observation across all three fact tables, per patient.
This is the "anchor" that every `*_patient_relative` window is computed
back from — **patient-relative, not wall-clock `now()`**. A window like
`latest_24h_patient_relative` means "the 24 hours ending at this
patient's own most recent data point," which is why two patients can
have different absolute time ranges for the "same" window.

#### `derived.dashboard_landing_snapshot` — precomputed landing data

One row per `(patient_device_id, window_key)` — `UNIQUE` constraint
enforces this, and it's also the upsert key. Written only by
`refresh_dashboard_landing_snapshot.sql`; read only via
`derived.v_landing_with_ack`.

| Column | Type | Notes |
|---|---|---|
| `patient_device_id` | `BIGINT FK` | |
| `window_key` | `TEXT` | e.g. `latest_24h_patient_relative`, `all_patient_relative`. See [§7 window keys](#window-keys). |
| `metrics` | `JSONB` | **Physical column name is `metrics`**, not `metric_latest` — the view aliases it (see below). Keyed by `metric_key`; each value is `{value, unit, severity, trend, observed_at, percent_of_reference}`. `severity`/`trend` come from `derived.metric_severity()` / `derived.metric_trend()` (below) computed at refresh time, not read time — this is what lets the landing table show colored severity/trend without a live hover call per cell. |
| `symptom_score` | `NUMERIC` | Top (max) current symptom score across all symptoms in the window; `NULL` if no symptom facts in window. |
| `symptom_summary` | `JSONB` | `{"severe": n, "moderate": n, "mild": n}` counts. |
| `symptom_items` | `JSONB` | Array of `{symptom_key, score, severity, observed_at}` for current (non-"none"-severity) symptoms, richest → weakest. |
| `risk_score` | `NUMERIC` | 0–1 fraction (**not** 0–100 — see below). |
| `risk_level` | `TEXT` | The stored 3-tier `low/medium/high` value copied from `risk_score_facts`. **The API does not use this column** — `landing_service.py` recomputes its own 5-tier `critical/high/mild/low/stable` value from `risk_score` in Python (`RISK_LEVEL_THRESHOLDS`). This is intentional, not a bug: two different vocabularies for two different purposes. |
| `risk_trend` | `TEXT` | `up`/`down`/`stable`, from `derived.metric_trend()` comparing first vs. last `risk_score` in the window. `NULL` if there's only one risk reading (or none) in the window. |
| `anchor_observed_at` | `TIMESTAMPTZ` | Copied from `v_patient_anchor_times` at refresh time — the window's end boundary. |
| `refreshed_at` | `TIMESTAMPTZ` | When this row was last (re)computed. |

**`risk_score` is a 0–1 fraction, not a percentage.** The API multiplies
by 100 and rounds for display (`landing_service.py`/frontend) to match
the visual-reference prototype's 0–100 badge. If you're reading this
table directly, don't expect `92`; expect `0.92`.

#### `derived.dashboard_metric_hover_snapshot` — precomputed hover detail

One row per `(patient_device_id, window_key, metric_key)` — also the
upsert key. Written only by `refresh_dashboard_metric_hover_snapshot.sql`;
read only by the hover endpoint.

| Column | Notes |
|---|---|
| `min_value`, `max_value`, `avg_value`, `latest_value` | Over all `measurement_facts` rows in the window. |
| `latest_observed_at` | Timestamp of the latest reading. |
| `points` | `JSONB` array of `{"t": observed_at, "v": metric_value}`, ordered by time — feeds the tooltip sparkline. |
| `point_count` | Convenience count of `points`. |

Severity here is **not stored** — the hover endpoint computes it at
read time via `derived.metric_severity(metric_key, latest_value)` in
the query itself (see §6). Trend is computed in Python from the
`points` series (first vs. last point), not from a stored column.

#### `derived.v_landing_with_ack` (view) — the landing read path

The one view `GET /api/dashboard/landing` actually queries. Joins the
snapshot with patient identity and live ack state:

```sql
derived.dashboard_landing_snapshot s
  JOIN  app.patient_devices pd  ON pd.patient_device_id = s.patient_device_id
  LEFT JOIN app.v_current_acknowledgments ack ON ack.patient_device_id = s.patient_device_id
```

Columns exposed (current definition, `083_alias_metrics_as_metric_latest.sql`):
`dashboard_landing_snapshot_id`, `patient_device_id`, `patient_label`,
`patient_status`, `window_key`, **`metric_latest`** (aliased from the
physical `metrics` column), `symptom_score`, `risk_score`, `risk_level`,
`anchor_observed_at`, `refreshed_at`, `ack_status`, `acknowledged_by`,
`acknowledged_at`, `ack_comment`, `symptom_summary`, `symptom_items`,
`risk_trend`.

Because the ack join is `LEFT JOIN` against a live table (not the
snapshot), acknowledging/commenting on a patient is reflected on the
very next landing request — no refresh needed.

#### SQL helper functions (`080_metric_display_helpers.sql`)

Shared so severity/trend logic lives in exactly one place instead of
drifting between the refresh script and the hover endpoint:

| Function | Used by | Purpose |
|---|---|---|
| `derived.metric_severity(metric_key, value)` | refresh script (write time) **and** `hover_service.py` (read time, live query) | Per-metric `critical/high/mild/stable` thresholds, one `CASE` branch per `metric_key`. |
| `derived.metric_trend(first_value, last_value)` | refresh script only, for both per-metric trend and `risk_trend` | Generic two-point `up/down/stable` (`GREATEST(abs(first)*0.03, 0.5)` threshold) — not metric-specific. |
| `derived.symptom_severity(score)` | refresh script only | `severe ≥4`, `moderate ≥2`, `mild ≥1`, else `none`. Items with `none` are excluded from `symptom_items`/`symptom_summary`. |

### `ops` schema

Bookkeeping only — never read by the API, only written by the refresh
scripts.

| Table | Purpose |
|---|---|
| `ops.job_runs` | One row per refresh script execution (name/status/timing/row count). Currently always logs `success` with the post-refresh table count — the scripts don't have failure-path instrumentation beyond letting `psql -v ON_ERROR_STOP=1` abort. |
| `ops.dashboard_refresh_state` | Last-refresh state per `(snapshot_name, window_key)`, upserted every refresh run. Query this to answer "when was window X last refreshed?" without scanning the snapshot table itself. |

## 5. Relationships

```
app.patient_devices (patient_device_id, PK)
        │
        ├──< derived.measurement_facts    (patient_device_id FK)
        ├──< derived.symptom_facts        (patient_device_id FK)
        ├──< derived.risk_score_facts     (patient_device_id FK)
        │        │
        │        └── derived.v_patient_anchor_times  (MAX(observed_at) per patient, all 3 fact tables)
        │                 │
        │                 └── refresh scripts scope every window's start/end from this
        │
        ├──< derived.dashboard_landing_snapshot        (written by refresh_dashboard_landing_snapshot.sql)
        ├──< derived.dashboard_metric_hover_snapshot    (written by refresh_dashboard_metric_hover_snapshot.sql)
        │
        └──< app.patient_device_acknowledgments (append-only)
                 │
                 └── app.v_current_acknowledgments (latest row per patient)

derived.dashboard_landing_snapshot ─┐
app.patient_devices                 ├─── derived.v_landing_with_ack  ◄── GET /api/dashboard/landing
app.v_current_acknowledgments   ────┘

derived.dashboard_metric_hover_snapshot ◄── GET /api/dashboard/landing/hover
  (derived.metric_severity() called live at read time, not stored)
```

Key point: the snapshot tables and the ack log are refreshed on
**completely different schedules** — snapshots are batch-refreshed
(run the refresh scripts), acks are live (no refresh needed, ever).

## 6. API endpoint → DB object map

| Endpoint | File | Reads from | Notes |
|---|---|---|---|
| `GET /health` | `app/main.py` | none | Liveness only. |
| `GET /api/dashboard/landing` | `app/routes/dashboard.py` → `app/services/landing_service.py` | `derived.v_landing_with_ack` | One query, filtered by `window_key`. `risk`/`search`/`source` filters and sorting happen in Python **after** fetch, not in SQL. |
| `GET /api/dashboard/landing/hover` | `app/routes/dashboard.py` → `app/services/hover_service.py` | `derived.dashboard_metric_hover_snapshot`, plus a live call to `derived.metric_severity()` in the same query | One row lookup by `(patient_device_id, window_key, metric_key)`. |

Neither endpoint ever queries `raw.*` or the `derived.*_facts` tables
directly — only the refresh scripts do. This is intentional (see
`landing_service.py`'s own docstring) so the dashboard stays fast and
never falls back to mock data if facts are missing — it reports
`schema_not_mapped`/empty state instead.

**Patient Detail (`/details`, `/signals`, `/signal-explorer`) is out of
scope for this landing-focused doc** — those *do* query
`derived.measurement_facts`/`derived.symptom_facts`/
`derived.vitalstream_signal_facts`/`derived.risk_score_facts` directly,
live, on every request (a deliberately different, simpler pattern than
landing's precomputed-snapshot approach). See
[`docs/signal_explorer.md`](signal_explorer.md) for the current
Signals tab and its `/signal-explorer` endpoint, including the
now-deprecated `/signals` endpoint it replaced.

## 7. Refresh pipeline

Order matters. Each stage depends on the previous one.

```
1. migrations   backend/app/sql/migrations/*.sql, in filename order (001 → 083)
2. seed         backend/app/sql/seeds/seed_synthetic_landing_data.sql
3. landing refresh   backend/app/sql/refresh/refresh_dashboard_landing_snapshot.sql
4. hover refresh     backend/app/sql/refresh/refresh_dashboard_metric_hover_snapshot.sql
```

Convenience scripts (`backend/scripts/`): `run_migrations.sh`,
`run_seed.sh`, `refresh_landing.sh`, `refresh_hover.sh`, and
`bootstrap_staging.sh` (all four, for a fresh database). All read
`DATABASE_URL` from the environment. Full commands: root `README.md`.

Both refresh scripts are idempotent (`ON CONFLICT ... DO UPDATE`) —
safe to re-run any time, e.g. after new synthetic data or on a
schedule. Migrations are **not** all idempotent (`081` is a plain
`ALTER TABLE ADD COLUMN`, which fails on a second run) — they're a
run-once-in-order sequence, not a repeatable apply.

### Window keys

The API's `window` query param (`6h`, `12h`, `24h`, `72h`, `7d`, `14d`,
`all`) maps to the stored `window_key` via
`app/services/dashboard_windows.py::WINDOW_KEY_MAP`:

| `window` param | `window_key` in the database |
|---|---|
| `6h` | `latest_6h_patient_relative` |
| `12h` | `latest_12h_patient_relative` |
| `24h` | `latest_24h_patient_relative` |
| `72h` | `latest_72h_patient_relative` |
| `7d` | `latest_7d_patient_relative` |
| `14d` | `latest_14d_patient_relative` |
| `all` | `all_patient_relative` |

Both refresh scripts populate all seven `window_key`s for every patient
on every run — there's no partial-window refresh option.

## 8. Troubleshooting

### Missing `derived.v_landing_with_ack`

**Symptom:** backend throws on `/api/dashboard/landing` — psycopg
`UndefinedTable: relation "derived.v_landing_with_ack" does not exist`
(surfaces to the client as an HTTP 500 with no useful body, since
`landing_service.py` doesn't catch this — it assumes the schema is
already migrated).

**Causes, in order of likelihood:**
1. Migrations were never run against this database at all.
2. Migrations were run only partway (stopped before `070_views_for_landing.sql`).
3. You're on an old checkout where `070_views_for_landing.sql` had a
   typo (`v_landing1_with_ack`) — fixed in the current committed
   version, but if migrations were applied from that older file, the
   view would have the wrong name. Re-pull and re-run `070` (drop the
   wrongly-named view first if it exists).

**Fix:** run `backend/scripts/run_migrations.sh` (or the manual `psql`
loop in the README) against the target database, in filename order.
Verify with `psql "$DATABASE_URL" -c '\dv derived.*'` — you should see
`v_landing_with_ack`, `v_patient_anchor_times`.

### Empty landing rows (`patients: []`)

**This is by design, not a bug** — the endpoint never falls back to
mock data. Check the response's `message` field to tell which case
you're in:

- `"No landing snapshot rows found for this window. Run .../refresh_dashboard_landing_snapshot.sql."`
  → the snapshot table has **zero rows** for that `window_key`. Either
  the refresh script was never run, or it was run before any patients
  existed (run the seed first, then the refresh).
- `"Loaded 0 patient(s)."` → the snapshot has data, but your
  `risk`/`search`/`source` query params filtered every row out
  client-side (in `landing_service.py`, after the SQL fetch). Try
  `risk=all&source=all` with no `search` to confirm the underlying data
  exists.

**Fix for the first case:**
```
psql "$DATABASE_URL" -c "SELECT window_key, count(*) FROM derived.dashboard_landing_snapshot GROUP BY window_key;"
```
If this returns no rows at all (or zero for your window), run the seed
then both refresh scripts (§7).

### Hover endpoint failures

- **`status: "not_found"` in a 200 response** — normal/expected, not an
  error. Means `derived.dashboard_metric_hover_snapshot` has no row for
  that exact `(patient_device_id, window_key, metric_key)`. Usually:
  the hover refresh script hasn't been run, or that patient genuinely
  has no `measurement_facts` for that `metric_key` in that window.
  Fix: run `refresh_hover.sh`; if still not found, check
  `derived.measurement_facts` directly for that patient/metric.
- **HTTP 422** — `metric_key` isn't one of
  `hr, sys_bp, dia_bp, map, rr, co, steps, sleep_hours`, or `window`
  isn't one of the seven valid values, or `patient_device_id` isn't a
  valid integer (see next section).
- **HTTP 500 mentioning `metric_severity` or `function ... does not exist`**
  — migration `080_metric_display_helpers.sql` hasn't been applied yet.
  The hover query calls `derived.metric_severity()` directly; without
  it, every hover request fails, not just edge cases.

### Wrong `patient_device_id` type

**`patient_device_id` is `BIGINT` end-to-end — it has never been a
UUID in this project.** `app.patient_devices.patient_device_id` is
`BIGSERIAL`, every FK referencing it is `BIGINT`, the hover endpoint's
query param is typed `int` (`app/routes/dashboard.py`), and the landing
response's `patient_device_id` field is a plain numeric string like
`"1"` (converted with `str()` for JSON, not because it's a UUID).

**Symptom if you pass a UUID or non-numeric string to the hover
endpoint:** HTTP 422, `"Input should be a valid integer"`.

**Fix:** copy the exact `patient_device_id` value from a
`/api/dashboard/landing` response's `patients[].patient_device_id`
field (e.g. `1`, `2`, `3`) and pass that plain integer to
`/api/dashboard/landing/hover?patient_device_id=...`. Don't generate or
assume a UUID for it.
