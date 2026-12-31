## Why

The asset page lists prices as a table, 20 rows at a time. With daily market prices a month already takes two pages, and how the price has moved can only be read
line by line. The table was built without a chart by the owner's decision of 2026-11-27, before daily prices and charts existed; the owner now asks for one.

## What Changes

- **Chart in the card «Ціни»** of the asset page, between the choice of the other asset and the table: the price over «30 днів», «6 місяців»,
  «12 місяців» (at first) or «Увесь час», with the latest price and its change over the period.
- **One pair at a time.** With «Усі» the table still lists every pair, and the chart shows one of them and names it. Prices in different assets never share a line.
- **The price the wallet uses.** Each point is the last price of its day from any source, by the rule of conversion. Manual prices and prices from exchanges are
  marked, each in its own shape.
- **Days without a price stay visible.** Nothing is interpolated: a dashed level line holds the last known price until the next one.
- **A choice of sources** («ринкова», «ручна», «з обміну») beside the choice of the other asset, for the chart and the table: all at first, any of them alone or together.
  Market prices alone are a line without the bumps of own purchases.
- **The choice of the other asset is complete at once.** Today it offers only what the loaded rows contain.

**UI (design + web):** the card «Ціни» on the asset page, wide and phone (`design/asset-price-chart/`); the line chart gets steps without a value and marks of points.

Not in this change: the chart on the administration page of a global asset (it needs an admin operation of its own); a choice of the step; several assets
on one chart; returns with coupons and distributions; a dashboard card; keeping the period in the address.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-prices`: the price series of a pair, the chart on the asset page, the choices of the filters, the list by source
- `wallets-analytics`: the line form of **Charts** may have steps without a value and marked points

## Impact

- **Modules:** `wallets` only, area `prices`. The dates of a series (`SeriesPeriod`) move from the area `analytics` to `wallets.api`, unchanged in the contract.
- **API:** new `GET /api/prices/series`, and an optional repeated `source` in `GET /api/prices`; without it the list answers as before. The series becomes a read tool of MCP like every wallet operation.
- **Isolation:** no new table and no migration. Manual prices and exchanges are read in the wallet's transaction under forced RLS; market prices are global reference data.
- **Compatibility:** nothing stored changes, so a rollback loses only the chart.
