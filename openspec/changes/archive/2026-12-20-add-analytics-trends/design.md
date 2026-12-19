## Context

`GET /api/analytics/categories` sums the counted postings per category and asset and converts nothing.
`Prices.convert` converts many amounts at one instant: it reads the latest price of every pair that can matter and
applies the pure `Conversion.convert`. `GET /api/valuation` values the balances at one instant. «Аналітика» already shows
several assets as lines of one row, and `design/` has neither charts nor colours for them.
NBU and CoinGecko prices have the instant of the start of their day, one per day.

The owner chose on 2026-12-19, before gate 1: only what the charts need in this change; the reporting currency by
default on «Аналітика»; net worth in a tab of its own.

Gate 1 (specs, design, tasks, and the split into `add-analytics-groupings`) approved by the owner on 2026-12-19.
Gate 2 (the mockup in `design/analytics-trends/`) approved by the owner on 2026-12-19. Decided in it:
- the readout is a row above the chart that shares its place with the legend, not a floating box;
- a point of the line stands at its step's label, the opening value at the start edge, and the axis of net worth need not start at zero;
- on a narrow chart some step labels are left out, never the marked one;
- `tools/design/charts.py` draws the same two forms for the static pages; `ui/chart/` follows its geometry.

## Goals / Non-Goals

**Goals:** sums, series and net worth in one currency that agree with each other and with the valuation; charts that
dashboard cards reuse; nothing stored that can go stale.

**Non-Goals:** grouping by account, folder or subject and balances on a date (`add-analytics-groupings`); series by category;
a comparison or several currencies on one chart; opening entries from a bar; caching; the dashboard cards.

## Decisions

**1. A day is converted at its end, and never with a price from the future.** The instant is the last microsecond of the local
day, or «now» for today and later. So a price or an exchange entered during the day counts for the whole day, and the
last net worth point equals the valuation. Alternative: each posting at its own instant; exact, but a price entered in the
evening would not apply to the morning's purchase, and nothing could be summed in SQL first.

**2. SQL sums per day, the rule stays pure.** Flows: the existing counted-postings query grouped also by
`(datetime AT TIME ZONE zone)::date`. That grouping is raw SQL around the typed query of the counted postings, so the filter's predicates
keep one definition (Quill binds the zone twice, and Postgres then does not see the grouped and the selected expression as one). Net worth: deltas per day and asset over the covered accounts,
added up in memory. `AnalyticsService` then converts and puts days into steps. Pure parts: `SeriesStep` (boundaries, `complete`, the
picked step) and the folding of days into points.

**3. Prices as series.** `PriceSeries` holds per pair the quotes of the span plus the last one before it, sorted, and finds the
latest at or before an instant by binary search with the tie rules of `Conversion.rate`. `Conversion` gets its rate lookup as a function, so
the order direct → one pivot → two pivots stays in one place and both callers share it. A property test compares the two. For stored
prices SQL keeps the last one per pair, owner and local day, which is all that rule 1 can use.
Alternative: precomputed daily rates; rejected, because manual and derived prices change in the past.

**4. Cost.** Ten years of one wallet (about 50 000 postings, 20 assets) is some thousands of day sums and up to tens of thousands of
prices, read by `prices_pair` and `postings_balance`. Net worth reads every posting of the covered accounts, as balances do today. Target:
under 500 ms per query on such data on a development machine, measured in task 3.8; if it is missed, the finding comes back to this
design before anything is cached.
Measured on 2026-12-19: 50 000 postings over ten years, 20 assets, 69 350 daily prices, over the routes against Postgres in a container,
the first run and the median of five more. Totals in UAH over ten years 334 and 158 ms, income and expenses 210 and 161 ms, net worth 144 and
129 ms; a year by days about 43 ms. Not measured: several pivots with many assets without a price. Nothing is cached.

**5. Unpriced sums of the totals are rows, not a new field.** With `in` a row in another asset is what was not counted. The answer keeps its
shape, generated clients and saved cards are untouched, and the web's lines per asset already show it. The two series, being new, have an
explicit `unconverted` like the valuation.

**6. `in` differs on purpose.** On the totals a missing `in` means «each on its own», as before. A series is one line, so there
it defaults to the reporting currency and otherwise fails as `ValuationAssetRequired`, like the valuation.

**7. One currency per query.** Three currencies are three requests, as the «Чиста вартість» card already does.
Alternative: a list of currencies; it would save reading the sums again but complicate every answer.

**8. The server picks the step.** It alone knows the dates of a relative or open period. The thresholds give at most 31 day, 27 week, 37 month
and 41 quarter points (steps cut at both ends included), which fits a phone. 400 points are a year of days with room to spare; a longer series
is refused, not thinned out, because thinning would hide bars.

**9. Flows follow the filter, net worth does not.** Only accounts and the period mean something for a balance. The tab therefore offers only
these, and its endpoint has no other parameters, instead of silently ignoring a category or a tag. A folder that is gone adds nothing here, as in the
«Чиста вартість» card, while in the ledger filter it empties the result; the choice here has one dimension, so it cannot widen.

**10. Own SVG components, no library.** `ui/chart/`: `ws-bar-chart` and `ws-line-chart` over a pure scale module (round ticks, positions). Two simple
forms do not justify a dependency, and the colours, theme, Ukrainian texts, keyboard and table are ours in any case. Alternatives:
Chart.js (canvas: no tokens, nothing for screen readers), ECharts or D3 (far more than two forms need). If later cards need stacked areas,
zoom or tens of series, this is decided again. A position on screen may be computed with `Number()`;
`web-coding-rules.md` §4 gets this one exception, texts still come from the decimal strings.

**11. Card links say `in=own`.** Dashboard cards show each asset on its own, and the default of «Аналітика» changes. Without `in=own` the
linked screen would show other figures than the card. Saved cards do not change, only the address they build.
Links and bookmarks made earlier open in the reporting currency.

**12. `getCategoryTotals` is described as it behaves**: each asset on its own unless `in` is given.

**13. Nothing covered means no points.** Covered accounts without a posting up to now give an empty series rather than a line of zeros, for a closed
period too; the tab can then say that there is nothing yet. The valuation drops an unpriced asset whose balances cancel out, as the series does.

## Contract

| Operation | Parameters | Errors |
| --- | --- | --- |
| `GET /api/analytics/categories` (`getCategoryTotals`) | + `in` | + `AssetNotFound` |
| `GET /api/analytics/income-expenses` (`getIncomeExpenses`) | ledger filter, `step`, `in` | `ValidationFailed`, `SeriesTooLong`, `AssetNotFound`, `ValuationAssetRequired` |
| `GET /api/analytics/net-worth` (`getNetWorth`) | `period`, `from`, `to`, `account`, `folder`, `step`, `in` | the same |

All are read operations of any member, and MCP tools. Each query runs in one wallet transaction with one «now».

The answers are the types `IncomeExpensesSeries` and `NetWorthSeries`: `IncomeExpenses` and `NetWorth` are taken by the dashboard cards.

## UI design

Pages in `design/analytics-trends/mockup/`, starting from `design/analytics/`: `income-1600` (filter column, chart, summary, tables),
`income-1280-dark` (a year by months, the unfinished month, a marked point), `income-own-1280` («Кожна окремо», no chart), `income-phone`,
`networth-1600`, `networth-phone-dark`, `states-1280` (not counted, no currency, nothing yet, accounts gone, chart failure, loading), `table-1280` (a chart as a table).

- The chart stands above the summary. The currency is a select beside the comparison; the step is a select in the chart's card.
- New in `design/`: chart tokens for income, expenses and the line (contrast checked in both themes), the classes `chart-…` and the page
  `components/chart-parts.html`. Bars differ also by position and order in the legend, an unfinished one by an outline.
- Keyboard: the chart is one tab stop; arrows move the marked point and its readout is a polite live region. On touch a tap marks a point.
- «Чиста вартість» is the glossary's term; «капітал» there means equity, so the tab does not use it.
- New glossary terms: крок, неповний період.
- Reused: `ws-tabs` or the route tabs of «Об'єкти», the filter panel limited to period and accounts, the states, `<ws-amount>`.

## Risks / Trade-offs

- [The default of «Аналітика» changes under its users] → the currency is written on the screen and «Кожна окремо» is one choice away.
- [Sums at each day's price differ from the total at today's price] → said in a short note by the currency choice.
- [A change in a pivot's old price changes past points] → wanted: everything is derived, nothing stored.
- [A step in net worth when an asset is first priced] → `unconverted` of the points before it says why.
- [Raw SQL could drift from the filter's typed predicates] → the test «Equal to the totals» over a filter with every dimension.

## Migration Plan

None: no schema change. Nothing new is stored, so going back to an older version is safe.
