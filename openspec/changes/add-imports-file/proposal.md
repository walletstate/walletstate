## Why

Many banks and exchanges only offer CSV/XLSX exports.

## What Changes

- Upload a file, pick a mapper, review and commit.
- XLSX as a mapper format (sheet, header, skipped rows), deferred from `add-imports-mappers`,
  which supports JSON and CSV; the preview takes an uploaded sample.

**UI (design + web):**
- File upload wizard: pick mapper, preview rows, review, commit.

## Capabilities

### New Capabilities
- `imports-file`: CSV/XLSX file import

### Modified Capabilities
- None

## Impact

- **Module:** `imports`; UI in `design/` and `web/`
- **Depends on:** `add-imports-mappers`, `scaffold-web-foundation`

- **Base from `add-imports-webhook`:** sources, deliveries, items, the dedup key, review,
  commit and re-map exist (`imports-ingest`); this change adds the source kind `File` and its
  delivery path, and modifies `imports-ingest` where it needs to.

> Status: short proposal — to be reviewed, then expanded with specs, design and tasks before implementation.
