# Tasks

## 1. Design

- [x] 1.1 `design/keep-unknown-dashboard-cards/` with `tools/design/new_mockup.py`: the state of the card (view, edit mode, phone in the dark theme) and the notice about a deleted dashboard
- [x] 1.2 README, `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `Unsupported` in the content of a card and in the bodies; `DashboardCardNotStored`; the description for MCP
- [x] 2.2 `sbt updateContract`

## 3. Backend

- [x] 3.1 A failing test of the list with an unknown type
- [x] 3.2 `StoredCard` and its codec; unit tests: unknown type, unknown value of a choice, a broken frame fails, a readable card is written as before, the stored JSON is kept whole
- [x] 3.3 Service: resolving kept cards in the transaction; the warning in the log
- [x] 3.4 Tests «Unknown type among other cards», «Known type with settings of a newer version», «Renaming keeps the stored card», «Resizing the placeholder», «Leaving the placeholder out», «Place that is not stored», «Same place twice», «Placeholder in a new dashboard», «Conflict before a wrong place», and creating, moving and deleting dashboards beside such a card

## 4. Web

- [x] 4.1 The state of the card, its name; the type is not offered in the editor
- [x] 4.2 «Зберегти як новий» without placeholders and the sentence in the notice
- [x] 4.3 Unit tests «Card of a newer version», «Rearranging around the placeholder», «Deleted dashboard with a placeholder»
- [x] 4.4 Ukrainian translations

## 5. E2E

- [x] 5.1 «Card of a newer version»: a stored card changed in the database to an unknown type; the dashboard opens, is renamed and saved, and the stored settings are unchanged

## 6. Docs sync

- [x] 6.1 `domain-model.md`: «Stored cards outlive releases» and what an unreadable card does; `design/mockups.md`
