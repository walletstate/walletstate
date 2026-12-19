## Why

After `add-analytics-trends` sums can be read in one currency and over time, but only by category. Members
also ask how much went through an account or was spent on a subject, and what the balances were on a date.

## What Changes

- Grouping of the totals by account, folder and subject besides category.
- Account balances on a chosen date (the balances and valuation APIs already take `at`).

**UI (design + web):** a grouping switch on «Аналітика»; a date on the balances.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-analytics`: groupings
- `wallets-prices`: valuation on a chosen date in the UI

## Impact

- **Module:** `wallets`, area `analytics`
- **Depends on:** `add-analytics-trends`

> Status: short proposal — split from `add-analytics-trends`; to be reviewed, then expanded with specs, design and tasks before implementation.
