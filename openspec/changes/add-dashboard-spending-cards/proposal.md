## Why

The first dashboard cards show what a wallet has; members also want to see there what it spends
and earns, without opening «Аналітика».

## What Changes

- Card «Витрати й доходи»: income, expenses and the result of a period, with the comparison of
  `wallets-analytics`.
- Card «Топ категорій»: the largest categories or folders of a period, as a share of the total.
- Both take the whole ledger filter (period, accounts, categories, subjects, tags, …) and link to
  «Аналітика» and «Операції» with it.
- Each asset on its own until `add-analytics-trends` converts totals into one currency.

**UI (design + web):** two card views and their settings in the card editor, with the filter panel.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: two card types

## Impact

- **Module:** `dashboards` (types and validation of the saved filter); data from `GET /api/analytics/categories`
- **Depends on:** `add-dashboards`

> Status: short proposal — split from `add-dashboards`; to be reviewed, then expanded with specs, design and tasks before implementation.
