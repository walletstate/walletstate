# Tasks

## 1. Design

- [x] 1.1 Bars of the result in `tools/design/charts.py`, `design/tokens/components.css` and `components/chart-parts.html`, above and below zero, light and dark
- [x] 1.2 Start `design/dashboard-net-income/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `Result` in `TrendShow`; the description for MCP, with what a subject filter counts
- [x] 2.2 `sbt updateContract`

## 3. Backend

- [x] 3.1 Unit tests: `Result` pinned as literal JSON, «Unknown side of a chart»
- [x] 3.2 Route test: a card with `Result` saved and listed
- [x] 3.3 Integration test: the series filtered by a subject equals the totals by subject, for an entry with income, a tax and a line of another subject

## 4. Web

- [x] 4.1 Bar chart: one series of the result, bars below zero, readout, table with three columns; unit tests of the layout and «Bars of the result»
- [x] 4.2 The card: unit tests «Net income of a subject», «Month below zero», «Income and expenses that cancel out», what has no price
- [x] 4.3 Editor: «Результат» and the hint; unit test «Categories of one side»
- [x] 4.4 Ukrainian translations of every new text; the space in the notice of a changed dashboard

## 5. E2E

- [x] 5.1 A card of a subject folder with «Результат» on the wide and the phone layout, saved and reloaded, with a month below zero and the table

## 6. Docs sync

- [x] 6.1 `domain-model.md`: `show` of `IncomeExpensesTrend`; `design/glossary.md` and `design/mockups.md` match what was built
