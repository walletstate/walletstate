# Tasks

## 1. Design

- [x] 1.1 Start `design/dashboard-money-flow-card/` with `tools/design/new_mockup.py`; the flow diagram in `design/components/`, the tokens `--chart-invested` and `--chart-deposits`; draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.2 README, glossary, `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `getPlacementTotals` with its description for MCP
- [x] 2.2 `MoneyFlow` in `CardContent` and `CardContentBody`; the description of the cards for MCP
- [x] 2.3 `sbt updateContract`

## 3. Backend

- [x] 3.1 The attribution as a pure function; unit tests «Bond bought with a fee», «One holding for another», «Two holdings in one entry», «Money for money»
- [x] 3.2 The queries and the service; tests on Postgres «Topped up and partly taken», «Interest that stays», «Interest paid out», «Deposit returned», «Opening balance of a deposit», «Sale and redemption», «Reinvested payment», «Filter by a category», «Paid in two currencies», «Cost, not value», «What is left is the change of money», «Placed money of another wallet»
- [x] 3.3 Measure the read with 10 000 exchanges
- [x] 3.4 Validator of the card; unit tests «Two levels in a flow», «Flow without a period», the stored form pinned as literal JSON; route test «Flow saved and listed»

## 4. Web

- [x] 4.1 The figures as a pure function; unit tests «Month with money spent, invested, deposited and left», «Spent and invested above income», «Sold for more than was bought», «Deposit returned in the period», «Refund above spending», «More rows than the limit», «By categories and assets», «The same figures as the card beside it»
- [x] 4.2 The drawing as a pure function and a component of `ui/chart`; unit tests of the heights, the least width and that both sides of the middle are equal
- [x] 4.3 The card: both lists, marking, links and notes; unit tests «Marking a row», «From a row to the entries», «Transfers and exchanges of money», «Narrowed flow», «Flow without a price», «Nothing to draw», «One of the reads fails», «Flow without a currency»
- [x] 4.4 Editor; unit tests «Adding a flow», «From top categories to a flow», «Flow of one side»
- [x] 4.5 The common period and currency; unit test «Flow follows the dashboard»
- [x] 4.6 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Adding a flow» with an asset bought and a deposit topped up, on the wide and the phone layout, saved and reloaded; «Flow on a phone» without sideways scrolling
- [x] 5.2 «Marking a row» by the keyboard and «From a row to the entries»

## 6. Docs sync

- [ ] 6.1 `domain-model.md`: money put into assets and on deposits, `MoneyFlow` and the types with a period; `design/glossary.md` and `design/mockups.md` match what was built
