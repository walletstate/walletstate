## Why

Some sources (exchanges, brokers) are pulled over HTTP on a schedule.

## What Changes

- API sources with request spec and schedule, manual trigger, runs.

**UI (design + web):**
- API sources screen: request, schedule, manual trigger, run history.

## Capabilities

### New Capabilities
- `imports-api`: scheduled HTTP pull import

### Modified Capabilities
- None

## Impact

- **Module:** `imports`; UI in `design/` and `web/`
- **Depends on:** `add-imports-mappers`, `scaffold-web-foundation`
- Credentials are sensitive config.

- **Base from `add-imports-webhook`:** sources, deliveries, items, the dedup key, review,
  commit and re-map exist (`imports-ingest`); this change adds the source kind `Api` and its
  delivery path, and modifies `imports-ingest` where it needs to.

> Status: short proposal — to be reviewed, then expanded with specs, design and tasks before implementation.
