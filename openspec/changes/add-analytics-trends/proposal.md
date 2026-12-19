## Why

«Аналітика» answers «how much per category in a period», each asset on its own. Members also need one
figure across currencies, and to see how income, expenses and net worth change over time. Dashboard
chart cards (`add-dashboard-chart-cards`) need the same data and the same charts.

## What Changes

- **Sums in one currency:** the totals by category can be converted into a chosen currency, each day's sums
  at the prices of that day. What has no price stays apart in its own asset, never as zero.
- **Income and expenses over time:** a new query with a point per day, week, month, quarter or year.
- **Net worth over time:** a new query with the value of all or chosen accounts at the end of each step.
- **«Аналітика»:** opens in the reporting currency, with a switch to any currency of the wallet or to
  «Кожна окремо» (as today); a chart of income and expenses; a second tab «Чиста вартість» with its chart.
- **Charts** as components of the design system, reusable by dashboard cards.
- The links of dashboard cards to «Аналітика» open it with each asset on its own, so the sums stay equal.
- Fix: the description of `getCategoryTotals` promised a conversion that did not exist.

**UI (design + web):** «Аналітика» with two tabs, the currency and step switches, two charts with their
tables and states (`design/analytics-trends/`).

Not in this change: grouping by account, folder and subject, and balances on a chosen date (split into
`add-analytics-groupings`); the dashboard chart cards; series by category; a comparison on a chart.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-analytics`: sums in a currency, two series, charts and the tab «Чиста вартість»
- `wallets-prices`: conversion at many instants
- `dashboards`: the link of a card of sums to «Аналітика»

## Impact

- **Module:** `wallets`, areas `analytics` (queries, endpoints), `entries` (sums per day) and `prices`
  (conversion at many instants). Nothing new in `wallets.api`: dashboard cards read the endpoints from the browser.
- **API:** `GET /api/analytics/categories` gets the optional `in` and the error `AssetNotFound`; without `in` its
  answer is unchanged. New: `GET /api/analytics/income-expenses` and `GET /api/analytics/net-worth`.
- **Isolation:** no new table and no migration. Postings, accounts and manual prices are read in the wallet's
  transaction under their forced RLS; market prices are global reference data, readable by every wallet.
- **MCP:** two new read tools; the description of `getCategoryTotals` is corrected.
- **Depends on:** `add-analytics-queries`, `add-prices`, `add-multi-currency-valuation`, `add-dashboard-spending-cards` (all merged)
