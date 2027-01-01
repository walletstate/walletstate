# Tasks

## 1. Design

- [x] 1.1 Start `design/dashboard-ratio-card/` with `tools/design/new_mockup.py`; the meter in `design/components/`; draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.2 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `Ratio` in `CardContent` and `CardContentBody`; the description of the cards for MCP
- [x] 2.2 `sbt updateContract`

## 3. Backend

- [x] 3.1 Validator of the card; unit tests «Period inside a sum», «Ratio without a period», «Goal out of range», the stored form pinned as literal JSON; route test «Ratio saved and listed»

## 4. Web

- [x] 4.1 The figures as a pure function; unit tests «Expenses of income», «Mandatory expenses covered by net passive income», «Own expenses left out», «Own expenses counted», «More than the whole», «Net income below zero», «Nothing to divide by», «Nothing earned yet», «Almost all»
- [x] 4.2 The meter as a component of `ui/chart`; unit tests of the arc and the marks, «Meter above a hundred»
- [x] 4.3 The totals by subject among the shared data of the cards; the card: sums, goal, links and notes; unit tests «Goal not to exceed», «Goal to reach», «Without a goal», «Sum without a price», «Only without a price», «No sums at all», «Subjects that no longer exist», «Ratio without a currency», «From a sum to the analytics», «One of the sums fails»
- [x] 4.4 Editor with two filters; unit tests «Expenses of income from the ready set», «Coverage from the ready set», «Changing a set-up card», «From income and expenses to a ratio», «Coverage of one side»
- [x] 4.5 The common period and currency; unit test «Ratio follows the dashboard»
- [x] 4.6 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Coverage from the ready set» on the wide and the phone layout, saved and reloaded; «Ratio on a phone» without sideways scrolling
- [x] 5.2 «From a sum to the analytics»: the same figure on both screens

## 6. Docs sync

- [x] 6.1 `domain-model.md`: `Ratio` and the types with a period; `design/glossary.md` and `design/mockups.md` match what was built
