## Context

`dashboards` stores cards as `jsonb`, and the browser runs their queries through `CardData`. `add-analytics-trends` added two series
endpoints, `in` on the totals by category, and `ws-line-chart` and `ws-bar-chart`, which know nothing of their screen but draw
their own frame, heading and a fixed height. Cards of sums link to «Аналітика» with `in=own`.

The owner chose on 2026-12-20, before gate 1: add the period «12 місяців» in this change; the bars show both sides or one, by a setting.

Gate 1 (specs, design, tasks) approved by the owner on 2026-12-20; gate 2 (mockups in `design/dashboard-chart-cards/`) on the same day.

## Goals / Non-Goals

**Goals:** charts on a dashboard with the figures of «Аналітика»; sums in one currency; stored cards unchanged.

**Non-Goals:** several currencies on one chart; categories over time; a comparison on a chart; a common period and variables of a dashboard;
grouping by account or subject (`add-analytics-groupings`); new endpoints.

## Decisions

**1. Two types, not one «chart» with modes.** `NetWorthTrend` and `IncomeExpensesTrend` ask different endpoints and have different
settings, so one type would be mostly optional fields. They are named after the cards whose values they draw over time: «Чиста вартість у часі» beside
«Чиста вартість», «Витрати й доходи в часі» beside «Витрати й доходи». `NetWorthSeries` and `IncomeExpensesSeries` are taken by the answers.
The working names «Динаміка» (of what?) and «Витрати за періодами» (the card can show income) were dropped.

**2. One currency per chart.** The endpoint takes one, and lines of one worth in UAH and USD need two axes. A second card gives the second currency.

**3. What a missing currency means differs by type**, as it does in the endpoints. For sums, none is «each on its own», which is also what
stored cards have. For a chart, which needs one currency, none is the reporting one, and the card follows it when it changes. The editor
starts a new card of sums with the reporting currency written into it, as «Аналітика» shows by default. Alternative: a special value
«reporting» for sums; it can be added later without a migration if a fixed currency turns out to be a nuisance.

**4. `NetWorthTrend` has its own period fields, not a ledger filter.** Only the period and accounts mean something for a balance; a whole filter would let a card
hold a category that is silently ignored. The fields have the names and the rules of the filter: the validator runs `LedgerFilterValidation` over
a filter of only these, as `AnalyticsValidation` does. `accounts` and `folders` keep the names of `NetWorth` and `Balances`.

**5. `SeriesStep` moves to `wallets.api`**, so `dashboards` checks and stores the same codes. Its calendar logic moves with it; the contract does not change.

**6. A step that gives too many points is not refused on saving.** With an open or a relative period it depends on the day the card is shown. The editor offers only
steps that fit now (`stepsFor`), and the card explains `SeriesTooLong`. Alternative: choose another step silently; rejected, because the card would not show what it says.

**7. `last-12-months` starts on the first day of a month**: 11 whole months and the current one to today, so a chart by months has 12 bars and only the last one
is unfinished. Automatic steps give months for it. Its previous period is the same days a year before, like `this-year`. The label is «12 місяців», like «30 днів».
A new chart starts with it; `this-year` would show a few days every January.

**8. The charts learn to live in a card.** Both components get `framed` (default true). Without a frame they draw no heading and no card around them, the host takes the name of the
card for the accessible name, and the plot takes the height of its container instead of the fixed one, at least 140 px. On a phone and in the table form the height is
the content's. `ws-bar-chart` gets `show` (both by default): one side has one bar per step, no result and no legend of sides. «Аналітика» passes
neither and does not change. The button «Показати таблицею» is an icon with a name in a card. The readout keeps one height with and without a marked point, so the plot does not move under
the pointer (a fixed height per width; a rarer, taller text lies over the top of the plot); for the same reason the note «Не враховано» is about the last point only, and a marked point that lacks something has the mark «не все враховано».

**9. Data.** `Need` gets `netWorth` and `flows`, two more `Answers` keyed by their query, so equal questions are one request and refresh after a write like the others.
The figures of cards of sums in a currency use the existing totals question with `in`. `show` is not a part of the question. `SeriesTooLong`, `AssetNotFound` and
`ValuationAssetRequired` become card states instead of a failure with «Спробувати ще раз», which would not help; `AssetNotFound` does so for every card with a currency.

**10. Not counted in the cards of sums.** With `in` a row of another asset is what has no price. Rows are split by asset before they are summed: those in the currency make the figures, the others the
note «не враховано». Their compared sums are not shown.

**11. Shared code.** The change since the opening value, the unpriced items of a point and the currency options move from `features/analytics` to `core/analytics` and `ui/chart`,
as features do not import each other. The card and the tab then cannot differ.

**12. Links** say the currency explicitly. A chart without one leaves `in` out, which «Аналітика» reads as the reporting currency too. The links of stored cards do not change.

**13. The editor.** The period panel of `ws-ledger-filter` with the dimensions `period` and `accounts` serves «Чиста вартість у часі», as it does the tab. The model gets `step`, `show` and
`sumsCurrency`, shared by sums and charts and apart from the currency of «Баланси», whose empty value means «do not value». `periodAdded` already knows that a
period was not chosen; the default now depends on the type.

## UI design

Pages in `design/dashboard-chart-cards/mockup/`, starting from `design/dashboard-activity-cards/` and `design/analytics-trends/`: `home-1600` (both charts among the existing cards),
`home-phone-dark`, `editor-networth-1600`, `editor-flows-1600`, `editor-flows-phone`, `editor-top-1600` (the currency of sums), `sums-1280` (both cards of sums in one currency, with what is not counted), `states-1280`
(loading, failure, no currency, currency gone, step too small, nothing yet, not started, accounts gone, one side, the marked point, the table, the narrowest and the lowest card).
Default sizes: 6 × 4 for both charts. Widths of 3 leave out labels of steps. The least height of the plot is 140 px, on a phone 200 px.

Design system: the unframed chart and bars of one side on `components/chart-parts.html`; no new colours. Glossary: the names of both cards, «12 місяців». `design/mockups.md` gets the cards
and the new option of the period.

## Risks / Trade-offs

- [Each chart is a query over years] → measured in `add-analytics-trends`: at most 334 ms at ten years of data; equal questions are shared. Forty different charts on one dashboard are possible and not limited.
- [A sum in one currency differs from today's rate] → each day at its own price, as «Аналітика» says; the editor has the same note.
- [The new period changes a shared list] → the server, the panel, the chips and the analytics take it from one list each; the exhaustive match over the presets does not compile without it.
- [Dragging a card by its chart] → the grip is in the head, so marking a point and dragging do not collide.
- [An older server cannot read the new types, and one unreadable card hides the whole list] → going back is not supported after saving them.

## Migration Plan

None: new types and an optional setting in the existing `jsonb`. Stored cards decode without a currency, which the pinned JSON tests cover.
