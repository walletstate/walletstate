# Tasks

## 1. Design

- [x] 1.1 Start `design/asset-price-chart/` with `tools/design/new_mockup.py`; new chart parts in `design/components/chart-parts.html`; draw the pages listed in `design.md` with invented data
- [x] 1.2 README, glossary (графік ціни, остання відома ціна), the note in `design/prices/README.md` that the chart decision is replaced, `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 The switches of sources in the mockups, `design/components/` and the README
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `getPriceSeries` with its query, validator, answer and descriptions; `SeriesPeriod` moved to `wallets.api`; `source` in `listPrices` and its validator
- [x] 2.2 `sbt updateContract`; the MCP tool list tests

## 3. Backend

- [x] 3.1 Pure series: winner per step, inverse, clipping, choice of the step; unit tests «Last price of a day», «Days without a price», «Stored the other way round», «Long history»
- [x] 3.2 Queries of the counters and the first price; `PricesService.series`
- [x] 3.3 Service tests on Postgres: «The point is what conversion uses», «Price before the period», «Reporting currency first» (and the pivot and newest fallbacks), «Price from the future», «Prices of another wallet», «Asset without prices»
- [x] 3.4 Sources: the list by source across pages, the series, its default pair; tests «Only market prices», «Pair of the chosen sources», «Market prices only», «Pages of one source»
- [x] 3.5 Route tests: «Invalid parameters together», «Unknown source», `AssetNotFound` for both assets
- [x] 3.6 Measure ten years of daily prices against 200 ms; write the result into `design.md`

## 4. Web

- [x] 4.1 `ws-line-chart`: steps without a value, marks, value text; tests «Steps without a value», legend, table; the net worth charts unchanged
- [x] 4.2 Series store of the card: pair, period, reload after a write, own failure; the filter from `counters`; tests «Two currencies», «Price added», «Chart fails», «Counter-asset beyond the first page»
- [x] 4.3 The chart in the card: summary with the change, periods, direction, too few prices; tests «Year of a fund», «Own purchase on the line», «No price for weeks», «Hryvnia page»; no chart on the administration page
- [x] 4.4 The switches of sources for the chart and the table; tests «Market prices alone», «Last source stays on», «One source», «Nothing from the chosen sources», «Manual price while manual ones are off»
- [x] 4.5 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 Prices added on the asset page appear on the chart; period, counter-asset and sources, wide layout
- [x] 5.2 «On a phone»: fits the width, a tap shows the price

## 6. Docs sync

- [x] 6.1 `domain-model.md`: the price series; `monorepo-structure.md` only if the move of `SeriesPeriod` touches what it says
