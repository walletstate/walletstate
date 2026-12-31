## Context

`PriceCard` shows `GET /api/prices` page by page. Net worth over time already loads the last price of every local day per pair and source (`storedInSpan`, `derivedInSpan`,
`latestStored`, `latestDerived`), and `ws-line-chart` draws evenly spaced steps that all have a value. The mockups of `design/prices/` say «No chart (owner decision)»; the
owner's request of 2026-12-31 replaces that.

Gate 1 (specs, design, tasks; one line of every source with own prices marked) approved by the owner on 2026-12-31.
The choice of sources (decision 10) was added at the owner's request on the same day, after the first look at the mockups. Gate 2 (the mockups with the choice of sources) approved by the owner on 2026-12-31.

## Goals / Non-Goals

**Goals:** see how a price moved; know where it is only the last known one; the line agrees with how the wallet values the asset.

**Non-Goals:** the administration page; choosing the step; returns with coupons and distributions; comparing assets; a dashboard card.

## Decisions

**1. In the card «Ціни», above the table.** The filter by counter-asset then governs both, and the figures behind the line are right under it. A card of its own would need
a second filter of assets and of sources. On a phone the table moves down by the height of the chart.

**2. One line through the last price of each step, of any source.** This is the rule of conversion for a direct pair, so the chart explains the value the wallet shows with «Усі ціни».
An own purchase away from the market is visible as a marked bump. Alternative: a line of market prices with own prices as loose dots. It is calmer, but needs a second
rule for assets without market prices (custom assets, bonds priced only by exchanges) and does not show the price in use. Who wants the calm line chooses «ринкова» (decision 10).

**3. Gaps are dashed and level.** Joining two distant prices with a slope would claim prices nobody knows. The level is what conversion really uses on those days; the dash
says that it is not a new price. No threshold for what counts as a gap: a step has a price or it has none.

**4. A series endpoint.** The list gives at most 100 prices a page, mixes pairs and is newest first; a year would take several requests and the choice of the last price of a
day would move to the client. The endpoint has no `step` parameter: it takes the shortest step within 400 points, so it never fails for length. The automatic step of analytics
would give a year only 12 points, too few for a price.

**5. `counters` in the answer.** The filter now knows only the assets of the loaded rows, so a rare pair could not be charted. The same read finds the default pair.

**6. The server gives `asset` in `counter`; the web turns the whole line** when the latest value is below 1, by the rule of the table applied once, so a pair around 1 does not flip
in the middle.

**7. Every drawn point is a whole price.** No point is «неповний»: a price of today is not a part of anything. The last step only may still get a later price.

**8. The period lives in the card.** It is a look at one card, like its filter, which is not in the address either. Default «12 місяців».

**9. Only the wallet's page now.** The administration card is the same component with other data; it needs an admin operation for market prices without a wallet and its zone. It can
follow as a small change.

**10. Sources are switches, not one choice.** Each source is turned on and off, all on at first, and the last one on stays on, so the card is never empty by a slip. They govern the chart and
the table, like the choice of the asset, and are not kept. They are the sources the asset has, not the pair, so they do not jump when the pair changes; with one source there is nothing to
choose. `counters` and `sources` in the answer ignore the filter for the same reason, while the pair picked for «Усі» respects it: otherwise «ринкова» could draw an empty pair beside a full table.
A manual price added while «ручна» is off turns it on, or the member would not see what they have just saved. The choice never changes how the wallet values the asset.

## Contract

| Operation | Request | Answer | Errors |
| --- | --- | --- | --- |
| `getPriceSeries` `GET /api/prices/series` | `asset`, `counter?`, `source*`, `from?`, `to?` | `PriceSeriesView` as in the spec | `ValidationFailed` 400, `AssetNotFound` 404 |
| `listPrices` `GET /api/prices` | adds `source*` | unchanged | unchanged |

Values are decimal strings. `PriceQuery`-like request and validator live in `wallets.api` beside the list's. Summary and description are for MCP too.

## Backend

- `PricesService.series` in one wallet transaction: visibility, counters, the pair, the opening price (`latest*`), the prices of the span (`*InSpan`). The new queries read,
  per counter and source, the first and the newest instant, stored and derived, so an open start needs no query of its own.
- The queries of the span already answer market, manual and derived prices apart, so the series drops the sources not chosen before it takes the winner. The list filters in its queries, for whole
  pages, and does not run the query of a kind that is not chosen.
- Pure part in `prices/domain`: orient, take the winner per step by `Conversion.quoteOrder` with direct before inverse, clip steps to the period. `prices` must not
  depend on `analytics`, which depends on it, so it uses `SeriesStep` from `wallets.api`; `SeriesPeriod` moves there.
- No migration: `prices_pair` and `prices_by_quote` serve the reads by pair.

## UI design

Pages in `design/asset-price-chart/mockup/`, starting from `prices/main` and `distributions/asset-fund-page`: `asset-1600` (a fund, 12 months, own purchases marked, a marked point),
`asset-gaps-1280-dark` (a fund priced monthly), `asset-phone-dark`, `states-1280` (loading, failure, too few prices, two currencies with «Усі», one source alone, no price from the chosen sources).

- Order in the card: head, the filters by asset and by source, pair and latest price with the change, the period (`segmented`), legend or readout of the marked point, plot, table.
- `ws-line-chart` gets points without a value, a mark per point and a text for a value (a price keeps up to 8 decimal places, an amount follows its asset). The net worth charts do not change.
- New parts in `design/components/chart-parts.html`: the dashed level line, the marks of a manual price and of an exchange, the switches of sources. Existing tokens.
- On a phone the plot is 240 px high, as other framed charts.

## Risks / Trade-offs

- [A purchase with a commission or at another hour bends the line] → it is marked and named; the table below links to the entry.
- [Weekends of an exchange-traded asset make short dashes] → honest and quiet; judged on the mockup.
- [A bond's price falls after a coupon and looks like a loss] → the card shows prices, not returns; coupons stay in their own card.
- [Many counter-assets on the page of UAH] → the filter wraps, as it already does once the rows are loaded.
- [Reading many years of daily prices] → at most one price per day, pair and owner leaves the database; target 200 ms for ten years.
  Measured on 2026-12-31 (3 652 daily market prices and 120 exchanges, Testcontainers Postgres on the developer machine, the request through the routes, median of 30 after warm-up):
  the whole history (120 monthly points) 17 ms, 12 months (334 daily points) 12 ms, the page of the quote currency of 21 such assets 32 ms (36 ms at most).

## Migration Plan

None: no schema change.
