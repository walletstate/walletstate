# Tasks

## 1. Design

- [x] 1.1 Start `design/analytics-groupings/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.2 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `getAccountTotals` and `getSubjectTotals`: bodies, the shared validator, descriptions for MCP
- [x] 2.2 `sbt updateContract`; counts in `ToolCatalogSpec`

## 3. Backend

- [x] 3.1 Query of the counted sums per account of a sum, per range and per day; service tests for every scenario of «Account of a sum»
- [x] 3.2 Totals by account; service tests «Adds up to the categories» (a filter with every dimension, with and without `in`), «Account only in the compared period», «Totals by account of another wallet»
- [x] 3.3 Totals by subject; service tests «Lines with and without a subject», «A subject that earns and costs», «Totals by subject of another wallet», and that they add up to the categories
- [x] 3.4 Route tests: every declared error, violations reported together
- [x] 3.5 Measure both queries on ten years of generated data (50 000 postings, 20 assets) against 500 ms; write the result into `design.md`

## 4. Web

- [x] 4.1 `totals-view` for trees of accounts and subjects with the rows outside a tree; the summary equal in every grouping; unit tests «Spending by account», «Wallet without subjects»
- [x] 4.2 The switch and `groupBy` in the address; test «Grouping in a link»
- [x] 4.3 «Згорнути все» and «Розгорнути все»; test «Only the folders»
- [x] 4.4 Links of accounts and subjects; test «Entries of an account»
- [x] 4.5 «Рахунки» on a date: address, the dated store, the strip, archived accounts; tests «Net worth at the prices of the date», «Date that cannot be shown», «Account archived since», a late answer of another date
- [x] 4.6 Account page: `date` in the address beside the register's filter, the link back; test «Date of the balance survives a reload»
- [x] 4.7 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Spending by account» on the wide and the phone layout, with the total equal to the one by category
- [x] 5.2 «Grouping in a link» and «Entries of an account»
- [x] 5.3 «Balances of a past date», «Date in a link», «To the account and back»

## 6. Docs sync

- [x] 6.1 `domain-model.md`: account of a sum, totals by account and subject, the date of the balances
