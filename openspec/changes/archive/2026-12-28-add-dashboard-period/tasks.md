# Tasks

## 1. Design

- [x] 1.1 Start `design/dashboard-period/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.2 README, glossary («Як у картках», «власний період»), `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `ownPeriod` in the five types with a period; the description for MCP
- [x] 2.2 `sbt updateContract`

## 3. Backend

- [x] 3.1 Unit tests: the stored form pinned as literal JSON, with and without `ownPeriod`; a setting unknown to this version is ignored
- [x] 3.2 Route tests «Own period saved», «Cards stored without the setting»

## 4. Web

- [x] 4.1 The card to show as a pure function; unit tests «Last month on every card», «Cards without a period», «Entries of all dates stay», «Card with its own period», «Period without a step», «Step without a period»
- [x] 4.2 The choice in the address; unit tests «Reload and another tab», «Invalid choice in the address», «Step that no longer fits»
- [x] 4.3 The common currency in the shown card and the address; unit tests «Whole dashboard in dollars», «Currency of a card with its own period», «Amounts that keep their currency», «Asset without a price in the common currency», «Wallet with one currency», «Currency of another wallet in the address»
- [x] 4.4 The button and its window on both layouts, the number of cards, the mark; unit tests «Nothing chosen», «Dashboard without periods», «Which cards follow»
- [x] 4.5 Links and the state of a step too small; unit tests «From a card to the entries», «Step of the dashboard too small»
- [x] 4.6 Edit mode and the editor's checkbox; unit tests «Editing while a period is chosen», «Setting up a card to keep its period»
- [x] 4.7 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Last month on every card» and «Reload and another tab» on the wide and the phone layout
- [x] 5.2 «Whole dashboard in dollars», reloaded
- [x] 5.3 «Setting up a card to keep its period», saved and reloaded; the selector by the keyboard

## 6. Docs sync

- [x] 6.1 `domain-model.md`: `ownPeriod`; `design/glossary.md` and `design/mockups.md` match what was built
