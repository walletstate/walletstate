## Why

Trends are read faster as charts: how net worth changes and how spending moves from month to month.

## What Changes

- Card «Динаміка»: net worth or balances of chosen accounts over time, in one or several currencies.
- Card «Витрати за періодами»: sums per week, month, quarter or year, optionally by category.
- The spending cards get totals in one currency.
- To settle when expanded: a common time range and variables for the whole dashboard.

**UI (design + web):** chart cards and their settings, sharing the charts of «Аналітика».

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: chart card types, converted totals

## Impact

- **Module:** `dashboards` (types and validation); data from the time series of `wallets-analytics`:
  `GET /api/analytics/net-worth`, `GET /api/analytics/income-expenses` and `in` of `GET /api/analytics/categories`
- **Web:** the charts are `ws-line-chart` and `ws-bar-chart` of `web/src/app/ui/chart/`
- **Depends on:** `add-dashboards`, `add-dashboard-spending-cards`, `add-analytics-trends`

> Status: short proposal — split from `add-dashboards`; to be reviewed, then expanded with specs, design and tasks before implementation.
