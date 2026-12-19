# Tasks

## 1. Design

- [x] 1.1 Entry rows, the queue figure and payment rows with their headings in the design system, light and dark
- [x] 1.2 Start `design/dashboard-activity-cards/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 Check that `Unsorted` without fields passes the JSON codec, OpenAPI and the client generator
- [x] 2.2 `Entries`, `Unsorted` and `UpcomingPayments`: domain, bodies with `RequiredList`, validators, descriptions for MCP; the period required per type
- [x] 2.3 `sbt updateContract`

## 3. Backend

- [x] 3.1 Unit tests: «Days that are not offered», «Omitted subjects», «No period», «Entries of all dates»
- [x] 3.2 Unit tests: stored JSON of the three types pinned as literals; «Cards stored before»
- [x] 3.3 Service and route tests: the three types saved and listed, also with ids of another wallet

## 4. Web

- [x] 4.1 Entry row and payment items shared from `core`; «Операції» and «Інструменти» unchanged
- [x] 4.2 `CardData`: entries by query and limit, the queue's summary, payments on demand; unit tests «New entry from the dashboard», «Deposits fail to load», a retry
- [x] 4.3 «Операції»: view and unit tests «Latest entries of an account», «No entries for the filter», the head without a period
- [x] 4.4 «Нерозібране»: view and unit tests «Entries wait», «Everything is sorted»
- [x] 4.5 «Найближчі виплати»: view and unit tests of its scenarios, unknown amounts and a renewing deposit
- [x] 4.6 Editor: settings of the three types, the optional period, the tree of instruments; unit test «Through a type without settings»
- [x] 4.7 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Операції» with a filter saved and shown after a reload, «From the card to the entries», «Opening an entry»
- [x] 5.2 «Нерозібране» to the queue, and the number after an entry is completed
- [x] 5.3 «Recorded payment», on the wide and the phone layout

## 6. Docs sync

- [x] 6.1 `domain-model.md`: the three card types and the optional period
- [x] 6.2 `design/glossary.md` and `design/mockups.md` match what was built
