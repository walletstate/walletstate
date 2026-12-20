## Why

The cards of «Головна» say how things are now; a trend is read faster as a chart: how net worth changes and how
spending moves from month to month. The spending cards also still list each currency on its own, although the
analytics can already sum them in one.

## What Changes

- Card «Чиста вартість у часі»: the line of net worth of the whole wallet or of chosen accounts and folders, with the last value and its change.
- Card «Витрати й доходи в часі»: bars per day, week, month, quarter or year with a saved ledger filter; both sides, only
  expenses or only income.
- «Витрати й доходи» and «Топ категорій» get a currency: all sums in one, or each asset on its own. Cards saved
  before keep showing each asset on its own.
- A period «12 місяців» (`last-12-months`) in the ledger filter, so a chart does not start empty every January. It appears
  on «Операції», the account page and «Аналітика» too.
- One currency per chart. Several currencies are several cards.

Left out: spending by category over time (the series has no categories); a common period and variables of a whole dashboard.

**UI (design + web):** two chart cards, their settings and the currency of the sums in the card editor; the charts of «Аналітика» drawn
inside a card, and bars of one side.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: two chart types, the currency of sums
- `wallets-ledger-filter`: the period `last-12-months`
- `wallets-analytics`: the previous period of `last-12-months`; a chart of one side

## Impact

- **Modules:** `dashboards` (types and validation, configuration only); `wallets` areas `entries` and `analytics` (the new period), and
  `wallets.api`, which publishes the step of a series
- **Data:** the browser reads `GET /api/analytics/net-worth`, `GET /api/analytics/income-expenses` and `GET /api/analytics/categories` with `in`; no new endpoints
- **Isolation:** nothing new is stored outside the `dashboards` table, which is wallet-scoped with forced RLS; the analytics endpoints check every id in the wallet
- **No migration.** Going back to an older version after saving chart cards is not supported, as with every new type.
- **Depends on:** `add-dashboards`, `add-dashboard-spending-cards`, `add-analytics-trends` (all done)
