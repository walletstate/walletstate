## Why

`add-analytics-queries` answers «how much per category in a period», each asset on its own. Members
also need one figure across currencies, trends, and the same sums seen by account or subject.

## What Changes

- Conversion of totals to the reporting currency, each posting at the price of its own date
  (conversion of many amounts at many instants; what has no price stays apart, never zero).
- Grouping by account, folder and subject besides category.
- Time series: sums per day, week, month, quarter or year, and net worth and balances over time.
- Account balances on a chosen date (the valuation API already takes `at`).

**UI (design + web):** reporting-currency switch, grouping switch and charts on «Аналітика»; a date on
the balances.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-analytics`: conversion, groupings and time series
- `wallets-prices`: conversion at many instants

## Impact

- **Module:** `wallets`, area `analytics`; published through `wallets.api` when dashboards need it
- **Depends on:** `add-analytics-queries`, `add-prices`

> Status: short proposal — split from `add-analytics-queries`; to be reviewed, then expanded with specs, design and tasks before implementation.
