# Tasks

## 1. Design

- [x] 1.1 Start `design/dashboard-category-rings/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.2 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `FoldersAndCategories` in `CardGrouping`, allowed only with `Pie`; the description for MCP
- [x] 2.2 `sbt updateContract`

## 3. Backend

- [x] 3.1 Unit tests: «Two levels in a list», the stored form pinned as literal JSON
- [x] 3.2 Route test: a card with `FoldersAndCategories` saved and listed

## 4. Web

- [x] 4.1 Move the choice of a group's sectors and the two-level legend out of `allocation/`; the tests of «Розподіл балансу» pass unchanged
- [x] 4.2 The split as a pure function; unit tests «Folders and their categories», «Sub-folders», «Small categories of a folder», «More folders than the limit», «Refund in a folder», «Only refunds in the rings», «The same total as by folders»
- [x] 4.3 The card: rings, legend, links and notes; unit tests «Marking a folder», «From the legend of the rings», «Two assets in rings», «Income on two levels», what has no price
- [x] 4.4 Editor: the grouping, the size of a new card; unit tests «Two levels only as a ring», «From one ring to two»
- [x] 4.5 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «From one ring to two» on the wide and the phone layout, saved and reloaded
- [x] 5.2 «Marking a folder» by the keyboard and «From the legend of the rings»

## 6. Docs sync

- [x] 6.1 `domain-model.md`: `groupBy` of `TopCategories`; `design/glossary.md` and `design/mockups.md` match what was built
