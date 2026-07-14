# Patient Detail → Signals: the Signal Explorer

Source of truth for the current Signals tab UI and its backend contract.
Reflects the committed state of `frontend/components/signal-explorer/`
and `backend/app/services/signal_explorer_service.py` at the time of
writing. Documentation only — nothing here changes behavior.

## 1. What it is

`Patient Detail → Signals` renders the **Signal Explorer**
(`frontend/components/signal-explorer/SignalExplorer.tsx`), reached via
the thin wrapper `frontend/components/patient-detail/SignalsTab.tsx`.
There is no other implementation of this tab — the earlier
single-source, overlay-chart version (`SignalChart.tsx` /
`SignalSelectorPanel.tsx`) has been deleted from the repository.

### UI capabilities

- **Stacked synchronized lanes** — one lane per selected signal, each
  with its own y-axis domain, sharing one real-timestamp x-axis across
  the whole stack (not array-index based).
- **Mixed-source selection** — VitalStream (Core vitals + Advanced
  hemodynamics), Fitbit, Symptoms, and Behavioral signals can all be
  selected simultaneously. The page's one global source control
  (`PatientDetailControlBar`) only filters which groups the selector
  *shows*; it never restricts which sources can actually be plotted
  together, and never clears an existing selection.
- **Six-lane limit** (`MAX_VISIBLE_LANES` in
  `components/signal-explorer/constants.ts`) — enforced client-side
  with an inline message, no blocking `alert()`.
- **Aggregation** — `Auto | Raw | 5 minutes | 20 minutes | Hourly |
  Daily`. Auto displays the resolved bucket width as `Auto → {resolution}`.
- **Custom absolute ranges** — an explicit start/end date-time form,
  validated client-side (both required, start before end) before ever
  sending a request.
- **Drag-to-zoom** — a horizontal pointer-drag across the lane stack
  selects a sub-range and switches to absolute mode; drags under 8px
  are ignored. A small history stack backs "← Back"; "Reset to window"
  clears the whole history and returns to the parent's patient-relative
  window.
- **Symptom observation markers** — every individual severity-symptom
  reading in range is rendered as a discrete marker (circle =
  below threshold, diamond = elevated — shape *and* color, not color
  alone), independent of the current aggregation setting.
- **Elevated symptom periods** — a shaded band per grouped run of
  elevated readings, rendered behind (never over) the individual
  markers. Explicitly exploratory terminology — never "clinical
  episode," "diagnosis," or "confirmed duration." See §2's
  `elevated_symptom_periods` for the exact fields and their meaning.
- **Anchor-relative (T=0) mode** — clicking any symptom observation
  marker re-anchors the whole lane stack to that observation's exact
  timestamp, with adjustable hours-before/hours-after and axis labels
  formatted as `T−48h … T=0 … T+12h`.

## 2. Endpoint: `GET /api/dashboard/patients/{patient_device_id}/signal-explorer`

Defined in `backend/app/routes/dashboard.py`; implemented in
`backend/app/services/signal_explorer_service.py`. **Temporary,
by design** — see §4 for its relationship to the older `/signals`
endpoint.

### Parameters

| Param | Notes |
|---|---|
| `source` | `all` \| `vitalstream` \| `fitbit` \| `symptoms`. Filters `available_metrics` only — never restricts which sources `metrics` can draw from. |
| `metrics` | Comma-separated metric keys to plot as lanes. Optional/blank — an empty explorer is a valid, deliberate state (no signal is pre-selected). |
| `window` | One of the existing Patient Detail window values (`24h/48h/72h/7d/14d/all`). Range-mode param — see below. |
| `start`, `end` | ISO 8601, timezone-aware. Absolute range mode. |
| `anchor_ts`, `pre_hours`, `post_hours` | Anchor-relative mode. `pre_hours` default 48 (>0), `post_hours` default 12 (≥0). |
| `aggregation` | `raw \| 5m \| 20m \| hourly \| daily \| auto`. Default `auto`. |
| `symptom_keys` | Comma-separated **severity** symptom keys only (never behavioral) — drives `symptom_observations`/`elevated_symptom_periods`, independent of whether that key is also in `metrics`. |
| `symptom_threshold` | Integer 1–5, default 4. |
| `symptom_gap_hours` | Positive number, default 36 (derived from this repo's ~24h daily symptom-survey cadence — see `symptom_episodes.py`'s own comment). |

### Range modes — exactly one per request

`window` XOR (`start` + `end`) XOR (`anchor_ts` + `pre_hours` + `post_hours`).
Supplying params from more than one mode is a 422. No range params at
all defaults to the 24h patient-relative window. Maximum resolved span
is 90 days (`MAX_EXPLORER_RANGE`); a wider request is a 422 with a
readable `detail` message (surfaced verbatim in the UI — see
`frontend/lib/api.ts`'s `ApiError`).

### Response structure

```jsonc
{
  "patient_device_id": "1",
  "source": "all",
  "range_mode": "window",              // "window" | "absolute" | "anchor_relative"
  "resolved_start": "2026-07-06T09:05:30Z",
  "resolved_end": "2026-07-07T09:05:30Z",
  "anchor_ts": null,
  "aggregation_requested": "auto",
  "resolution_used": "hourly",         // the resolved bucket width, always present
  "bucket_seconds": 3600,              // null only when resolution_used == "raw"
  "available_metrics": [ /* AvailableSignal[] — full list for `source`, regardless of selection */ ],
  "lanes": [ /* SignalExplorerLane[] — one per requested `metrics` key */ ],
  "symptom_observations": [ /* every individual reading for `symptom_keys`, always raw, never aggregated */ ],
  "elevated_symptom_periods": [ /* grouped runs — see below */ ],
  "symptom_threshold": 4,
  "symptom_gap_hours": 36.0,
  "warnings": []                        // e.g. an explicit "raw" request auto-downgraded over the point-count safety limit
}
```

Each `elevated_symptom_periods` entry: `symptom_key`, `label`,
`threshold`, `first_elevated_at`, `last_elevated_at` (an actual
observed elevated reading), `display_end_at` (**visualization boundary
only** — never an assertion that the symptom was present for that
whole span), `peak_score`, `peak_at`, `reading_count`,
`is_open_at_range_end`. See `backend/app/services/symptom_episodes.py`
for the grouping algorithm and the exact distinction between
`last_elevated_at` and `display_end_at`.

### Safety limits

`MAX_EXPLORER_RANGE = 90 days`. `MAX_RAW_POINTS_PER_SERIES = 5000` — an
explicit `aggregation=raw` request whose data would exceed this is
auto-downgraded to the next resolution rung, with a note in
`warnings`; `auto` never selects `raw` for a series that would exceed
it in the first place.

### Terminology disclaimer

"Elevated symptom period" is an exploratory display grouping — scores
at or above a caller-chosen threshold, grouped by a reporting-gap
rule. **It is not a clinical episode, a diagnosis, or a confirmed
symptom duration.** The UI surfaces this as a caption wherever a band
is shown: *"Grouped from recorded symptom scores using the selected
threshold and reporting-gap rule."*

## 3. Backend architecture

- `backend/app/services/signal_data.py` — the one authoritative
  `SIGNAL_META` (metric labels/units/groups/sources), source key sets,
  and per-source SQL (hardcoded query text; the only request-derived
  values that ever reach these queries — metric keys, timestamps,
  bucket width, bucket origin — pass through psycopg `%(name)s`
  placeholders, never string-built). Shared by both `/signals` and
  `/signal-explorer`.
- `backend/app/services/symptom_episodes.py` — pure, no database
  access; the elevated-period grouping algorithm.
- `backend/app/services/signal_explorer_service.py` — range-mode
  resolution, `auto`-aggregation selection, orchestrates the two
  modules above.

## 4. Legacy endpoint: `GET /api/dashboard/patients/{patient_device_id}/signals`

**Deprecated.** Retained temporarily, unmodified (same route, params,
response shape, and tests), because a repo-wide search found no
remaining in-repository caller (frontend, scripts, or docs) — but no
confirmation yet that no *external* consumer depends on it. See the
docstring on `get_patient_signals` in `backend/app/routes/dashboard.py`
for the exact deprecation note. `/signal-explorer` above is its
replacement. Do not add new callers of the legacy endpoint; do not
remove it without a separate, explicit follow-up change.
