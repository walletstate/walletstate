## Why

A configurable home page with balances, recent activity and charts, instead of a fixed report set.

## What Changes

- Multi-tab dashboards (views → grid → widgets), app widgets and analytics panels, variables, time range; Home = default dashboard.
- Widgets in one or several currencies (for example net worth in UAH, USD and EUR), chosen per
  widget, by the conversion of `add-multi-currency-valuation`.

**UI (design + web):**
- Home dashboard: tabs, widget grid, edit mode, widget configuration.

## Capabilities

### New Capabilities
- `dashboards`: configurable multi-tab dashboards

### Modified Capabilities
- None

## Impact

- **Module:** `dashboards` (saved configuration only; the queries stay in `wallets`, area `analytics`); UI in `design/` and `web/`
- **Depends on:** `add-analytics-queries`, `add-analytics-trends`, `add-multi-currency-valuation`, `scaffold-web-foundation`
- Panel queries use `wallets-analytics`.

> Status: short proposal — to be reviewed, then expanded with specs, design and tasks before implementation.
