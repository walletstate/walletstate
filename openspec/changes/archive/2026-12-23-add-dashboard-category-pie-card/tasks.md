# Tasks

## 1. Design

- [x] 1.1 Eight colours of slices and the neutral one, light and dark, checked for contrast and colour blindness; the ring on `components/chart-parts.html`
- [x] 1.2 Start `design/dashboard-category-pie-card/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `view` of `TopCategories`: domain, body, validator with the limit by view, description for MCP
- [x] 2.2 `sbt updateContract`

## 3. Backend

- [x] 3.1 Unit tests: «Limit out of range», «Too many slices», unknown `view`
- [x] 3.2 Unit tests: «Top categories stored without a view», the new field pinned as literal JSON, an unknown field of a stored card ignored
- [x] 3.3 Route test: a card with `Pie` saved and listed

## 4. Web

- [x] 4.1 The ring component with unit tests: angles, one full slice, a tiny slice, marking
- [x] 4.2 The card: unit tests «Split by category», «Split by folder», «Refund in a ring», «Only refunds», «Several assets in rings», «Marking a slice»
- [x] 4.3 Links of slices: unit test «From a slice to the entries»; none in a preview and on «Решта»
- [x] 4.4 Editor: «Вигляд», the limit by view; unit test «From a list to a ring»
- [x] 4.5 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «From a list to a ring», on the wide and the phone layout, saved and reloaded
- [x] 5.2 «From a slice to the entries» and marking by keyboard

## 6. Docs sync

- [x] 6.1 `domain-model.md`: `view` and its limit; `design/glossary.md` and `design/mockups.md` match what was built
