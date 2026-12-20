# Tasks

## 1. Design

- [x] 1.1 The chart without a frame that fills its container, and bars of one side, in the design system, light and dark
- [x] 1.2 Start `design/dashboard-chart-cards/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `last-12-months` in the ledger filter and its descriptions
- [x] 2.2 `SeriesStep` in `wallets.api`; `sbt updateContract` shows no diff for it
- [x] 2.3 `NetWorthTrend`, `IncomeExpensesTrend` and `currency` of `IncomeExpenses` and `TopCategories`: domain, bodies, validators, descriptions for MCP
- [x] 2.4 `sbt updateContract`

## 3. Backend

- [x] 3.1 Unit tests: «Last 12 months», also on 31 January and 29 February; «Last 12 months against the year before»
- [x] 3.2 Route test: entries and totals with `period=last-12-months`
- [x] 3.3 Unit tests: «Chart without a period», omitted lists, conflicting period and dates, unknown `show`
- [x] 3.4 Unit tests: stored JSON of the new types pinned as literals; «Sums stored without a currency» with the literals stored before this change
- [x] 3.5 Service and route tests: the new types saved and listed, «Currency outside the wallet»
- [x] 3.6 `ArchitectureSpec` passes

## 4. Web

- [x] 4.1 The period «12 місяців» in the filter, the chips and the panel, with unit tests
- [x] 4.2 Charts without a frame, with the height of the container, and bars of one side; unit test «Bars of expenses alone»; «Аналітика» unchanged
- [x] 4.3 Summary of the line, unpriced items and currency options shared from `core/analytics` and `ui/chart`
- [x] 4.4 `CardData`: both series shared by question, refreshed after a write, and the states of `SeriesTooLong`, `AssetNotFound`, `ValuationAssetRequired`
- [x] 4.5 «Чиста вартість у часі»: view and unit tests of its scenarios and of the states without points
- [x] 4.6 «Витрати й доходи в часі»: view and unit tests of its scenarios, «Step too small for the period»
- [x] 4.7 «Витрати й доходи» and «Топ категорій» in one currency: unit tests «In one currency», «One ranking in one currency», and without a currency as before
- [x] 4.8 Links: unit tests «From a chart to the analytics», a converted row of «Топ категорій», and `in=own` without a currency
- [x] 4.9 Editor: settings of both charts, the currency of sums, the default period by type; unit test «From sums to a chart»
- [x] 4.10 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Adding a chart», on the wide and the phone layout
- [x] 5.2 «From a chart to the analytics», with the same last value; «The same as the figure beside it»
- [x] 5.3 «Expenses of a category by months», read by keyboard and as a table
- [x] 5.4 «One ranking in one currency», changed from «Кожна окремо» in the editor
- [x] 5.5 «Making a chart taller» and «Narrow card»

## 6. Docs sync

- [x] 6.1 `domain-model.md`: the types, the currency of sums, the new period
- [x] 6.2 `monorepo-structure.md` if it lists what `wallets.api` publishes; `design/glossary.md` and `design/mockups.md` match what was built
