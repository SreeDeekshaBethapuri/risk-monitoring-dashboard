# Dashboard Schema Mapping

Superseded for `/api/dashboard/landing` and `/api/dashboard/landing/hover`:
the concrete schema now lives in `backend/app/sql/migrations/`, and those
endpoints query `derived.v_landing_with_ack` /
`derived.dashboard_metric_hover_snapshot` directly — there's no more
generic `SCHEMA_*` env-driven mapping for them. Kept below as a historical
reference of how those tables were decided; still relevant if a future
endpoint (e.g. patient detail) needs to map against a schema that isn't
finalized yet.

## Patient

- Patient table:
- Patient id column:
- Display label column (e.g. de-identified label, not name):

## Measurement

- Measurement table:
- Metric key column:
- Metric value column:
- Observed timestamp column:

## Symptom

- Symptom table:
- Symptom score column:

## Risk score (if present — optional table)

- Risk score table:
- Risk score column:
- Risk score timestamp column:
- Risk score patient reference column (FK to patient id):

## Notes

- Any additional joins, filters, or caveats needed to assemble the
  landing dashboard view:
