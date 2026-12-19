# Tasks

## 1. Design

- [x] 1.1 Income and expense figures, ranked rows with a share bar, and the filter line in the design system, light and dark
- [x] 1.2 Start `design/dashboard-spending-cards/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 Move `SubjectId`, the ledger filter's value types, `LedgerFilterQuery` and `LedgerFilterValidation` to `wallets.api`; `sbt updateContract` shows no diff
- [x] 2.2 `IncomeExpenses` and `TopCategories` with the saved filter: domain, bodies with `RequiredList`, validators, descriptions for MCP
- [x] 2.3 `sbt updateContract`

## 3. Backend

- [x] 3.1 Unit tests: «Invalid filter», «Omitted list», «No period», «Limit out of range», and normalisation of repeated values
- [x] 3.2 Unit tests: stored JSON of both types pinned as literals; the cards stored before this change still decode
- [x] 3.3 Service and route tests: both types saved and listed, «Category outside the wallet»
- [x] 3.4 `ArchitectureSpec` passes: `dashboards` uses only `wallets.api`

## 4. Web

- [x] 4.1 Move the totals view, sum links, span texts and comparison types to `core/analytics`; «Аналітика» unchanged
- [x] 4.2 `CardData`: totals by query, shared, refreshed after a write, preview's dropped; `LedgerLookups` on demand
- [x] 4.3 Saved filter to and from `LedgerFilter`; filter line, links, «gone»; unit tests «Relative period stays relative», «Narrowed card», «Folder narrowed by the filter», «Folder of a filter was deleted»
- [x] 4.4 «Витрати й доходи»: view and unit tests of its scenarios and of «Month without entries»
- [x] 4.5 «Топ категорій»: view and unit tests of its scenarios, equal sums, folders with refunds, «<1 %»
- [x] 4.6 Editor: filter panel, comparison, side, grouping, limit; unit test «Changing the type»
- [x] 4.7 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Adding a card with a filter», saved and shown after a reload
- [x] 5.2 «From the card to the analytics», with the same sums, and a category's row to «Операції»
- [x] 5.3 «Month against the previous one» on the wide and the phone layout

## 6. Docs sync

- [x] 6.1 `domain-model.md`: the card types, the saved filter, and the evolution rule about the filter's rules
- [x] 6.2 `monorepo-structure.md`: what `wallets.api` publishes, if it lists it
