# Tasks

## 1. Design

- [x] 1.1 Two rings, shades of the eight colours in both themes and the two-level legend on `design/components/chart-parts.html`
- [x] 1.2 Start `design/dashboard-allocation-card/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `assets` of each account in `getValuation`; its description for MCP
- [x] 2.2 `Allocation`: domain, body, validator, description for MCP
- [x] 2.3 `sbt updateContract`

## 3. Backend

- [x] 3.1 Valuation: service tests «Assets of an account», «Assets by market prices»; the other figures unchanged
- [x] 3.2 Unit tests: «Unknown grouping», «Allocation without folders», the stored form pinned as literal JSON
- [x] 3.3 Route test: an `Allocation` card saved and listed

## 4. Web

- [x] 4.1 The split as a pure function; unit tests «By type», «By account», «By folder», «Inside one folder», «Assets alone», «Small assets of a group», «More than eight groups», «Debt within a group», «Debt on its own account», «Nothing above zero»
- [x] 4.2 The two rings: angles, equal edges of both rings, a tiny sector, one full sector, marking; unit tests «Marking a group», «Edges of the rings»
- [x] 4.3 The card: legend, links, notes and states; unit tests «The same as the net worth beside it», «Own prices and no price», «From the legend», «No currency»
- [x] 4.4 Editor: grouping, accounts, currency, prices; unit tests «Adding an allocation», «From net worth to allocation»
- [x] 4.5 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Adding an allocation» on the wide and the phone layout, saved and reloaded, with the same total as «Чиста вартість»
- [x] 5.2 «Marking a group» by the keyboard and «From the legend»

## 6. Docs sync

- [x] 6.1 `domain-model.md`: the valuation's answer if it is described there, the type `Allocation`; `design/glossary.md` and `design/mockups.md` match what was built
