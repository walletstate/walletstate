## Why

The first dashboard cards show what a wallet has; members also want to see there what it spends
and earns, without opening «Аналітика».

## What Changes

- Card **«Витрати й доходи»**: income, expenses and the result of a period per asset, next to the
  previous period.
- Card **«Топ категорій»**: the largest expense or income categories (or folders) of a period,
  each with its share.
- Both save a whole **ledger filter**: relative periods stay relative, so «Цей місяць» is always
  the current month. The card editor gets the filter panel.
- A card names its period and what else narrows it, and links to «Аналітика» and «Операції» with
  the same filter.
- The rules of the ledger filter become available to other modules, so a saved filter and a query
  are checked by the same code.

Each asset stays on its own: nothing is added or converted across assets.

**UI (design + web):** two card views, their settings in the card editor with the filter panel,
and their states (`design/dashboard-spending-cards/`).

Not in this change: totals in one currency and time series (`add-analytics-trends`), cards of
entries and payments (`add-dashboard-activity-cards`), charts and a common period of a dashboard
(`add-dashboard-chart-cards`).

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: two card types with a saved ledger filter, their views and settings

## Impact

- **Module:** `dashboards` (card types and their validation). From `wallets.api` it uses the ledger
  filter's parameters and rules and `SubjectId`, which move there from the areas `entries` and
  `subjects`; the contract of the existing endpoints does not change.
- **Data:** the browser reads `GET /api/analytics/categories`; no new endpoint.
- **Isolation:** no new table and no migration: cards stay in `dashboards.cards` under its forced RLS.
  Ids in a filter are not checked against the wallet; the totals endpoint reads only the caller's
  current wallet, so a foreign id matches nothing.
- **MCP:** the dashboard tools accept the new types; their descriptions say how to fill a filter.
- **Depends on:** `add-dashboards` (merged)
