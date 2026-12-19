## Why

A home screen should also say what happened lately and what needs attention: new entries, the queue of
«Нерозібране», and payments that are due or coming.

## What Changes

- Card **«Операції»**: the latest entries of a saved ledger filter, linking to «Операції» with it. Its
  period is optional, unlike in the cards of sums.
- Card **«Нерозібране»**: how many entries wait in the queue and their balance per asset, linking to it.
- Card **«Найближчі виплати»**: what is due to be recorded and what comes next from deposits, bonds, funds and
  stocks within a chosen number of days, with forecasts marked; for the whole wallet or chosen subjects.
- The cards read their data again after a write in the app.

**UI (design + web):** three card views, their settings in the card editor and their states
(`design/dashboard-activity-cards/`).

Not in this change: recording, linking or skipping payments and sorting entries from a card; every
payment of a long horizon (only the next one of each instrument); time series and charts
(`add-analytics-trends`, `add-dashboard-chart-cards`).

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: three card types, their views and settings; a saved filter without a period

## Impact

- **Module:** `dashboards` (card types and their validation); typed ids and the ledger filter from `wallets.api`.
- **Data:** the browser reads `GET /api/entries`, `/api/unsorted/summary`, `/api/deposits` and
  `/api/holdings`; no new endpoint and no change to them.
- **Isolation:** no new table and no migration: cards stay in `dashboards.cards` under its forced RLS. Ids in
  a card are not checked against the wallet; the endpoints read only the caller's current wallet, so a
  foreign id matches nothing.
- **MCP:** the dashboard tools accept the new types; their descriptions say how to fill them.
- **Depends on:** `add-dashboards`, `add-dashboard-spending-cards` (merged)
