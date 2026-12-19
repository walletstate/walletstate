# Tasks

## 1. Design

- [x] 1.1 Chart tokens, `chart-` classes and `design/components/chart-parts.html`, light and dark, contrast checked
- [x] 1.2 Start `design/analytics-trends/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [ ] 2.1 `in` and `AssetNotFound` on `getCategoryTotals`, and its corrected description
- [ ] 2.2 `getIncomeExpenses` and `getNetWorth`: queries, validators, bodies, `SeriesTooLong`, descriptions for MCP
- [ ] 2.3 `sbt updateContract`; counts in `ToolCatalogSpec`

## 3. Backend

- [ ] 3.1 `PriceSeries` and the shared rate lookup of `Conversion`; property test «The same as one by one», unit tests «Price before the span», «First price inside the span»
- [ ] 3.2 `SeriesStep`: boundaries, `complete`, the picked step, the limit; unit tests «Unfinished month», «Step picked by the system», «Too many points», days with a clock change
- [ ] 3.3 Queries: counted postings per day, balance deltas per day, prices of a span (stored and derived)
- [ ] 3.4 Totals with `in`; service tests «Each day at its own price», «Price set during the day», «Priced only later», «The compared period at its own prices», «Asset of another wallet as the currency»; the answer without `in` unchanged
- [ ] 3.5 Income and expenses over time; service tests «Months of a year», «Equal to the totals» (a filter with every dimension), «All time», «Other wallets»
- [ ] 3.6 Net worth over time; service tests «Value changes with the rate», «The last point is the valuation», «Transfer between own accounts», «Not priced yet», «Account of another wallet»
- [ ] 3.7 Route tests: every declared error, violations reported together
- [ ] 3.8 Measure the three queries on ten years of generated data (50 000 postings, 20 assets) against the 500 ms target; write the result into `design.md`

## 4. Web

- [ ] 4.1 `ui/chart/`: scale module with unit tests, `ws-bar-chart`, `ws-line-chart`; tests «Reading a chart by keyboard», «The same figures as a table»
- [ ] 4.2 Currency choice and `in` in the address; tests «Currency in a link», «Wallet without a reporting currency», «Sum without a price», «Two assets stay apart»
- [ ] 4.3 Income and expenses chart with the step; tests «Chart without a currency», «The chart fails»
- [ ] 4.4 Tabs and «Чиста вартість»; tests «Change over the year», «Only some accounts», «Filter kept between the tabs»
- [ ] 4.5 Links: «Entries behind a converted sum»; `in=own` from dashboard cards, test «From the card to the analytics»
- [ ] 4.6 Error texts for `SeriesTooLong`; Ukrainian translations of every new text

## 5. E2E

- [ ] 5.1 «Sums in the reporting currency», and «Кожна окремо» as before
- [ ] 5.2 «A year by months» on the wide and the phone layout: the bars equal the summary
- [ ] 5.3 «Only some accounts» and «Filter kept between the tabs»
- [ ] 5.4 «From the card to the analytics» with equal sums; existing analytics tests adapted to the new default

## 6. Docs sync

- [ ] 6.1 `domain-model.md`: conversion per day, the two series, the covered accounts
- [ ] 6.2 `web-coding-rules.md`: charts and the exception for positions; `add-dashboard-chart-cards` points at the endpoints and components
