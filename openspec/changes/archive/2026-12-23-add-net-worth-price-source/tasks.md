# Tasks

## 1. Design

- [x] 1.1 Start `design/net-worth-price-source/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.2 README, glossary («ринкові ціни», «за власними цінами»), `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 Rebase on `main` with `add-dashboard-category-pie-card`; check the dashboards deltas against the merged spec
- [x] 2.2 `prices` and `ownPriced` in `getValuation` and `getNetWorth`, `prices` in the two card types; descriptions for MCP
- [x] 2.3 `sbt updateContract`

## 3. Backend

- [x] 3.1 The pure rule with the price source and the fallback; unit tests for every scenario of «Conversion by market prices»
- [x] 3.2 `convert` and `convertDays` with the source; service tests for global and custom assets, and that both give the same results at the same instants
- [x] 3.3 Valuation: service tests «Valued by market prices», «Own price named per account», «Other wallets' prices»; unchanged figures without `prices`
- [x] 3.4 Net worth over time: service tests «A price that grows between trades», «Own trade does not move the line», «Market prices start inside the period», «The last point is the valuation»
- [x] 3.5 Dashboards: tests «Unknown price source», «Net worth cards stored without a price source», decoding a card with an unknown field
- [x] 3.6 Route tests: `prices` with another value, reported together with other violations
- [x] 3.7 Measure ten years of net worth by market prices against 500 ms; write the result into `design.md`

## 4. Web

- [x] 4.1 `prices` in the address of «Чиста вартість», the select, «За власними цінами» of the marked point; tests «Market prices in a link», «Own prices of the marked point»
- [x] 4.2 Card «Чиста вартість у часі»: query, head, own prices, the link to «Аналітика» with the setting; test «Line by market prices»
- [x] 4.3 Card «Чиста вартість»: valuations asked for per currency and source; test «The same as the line beside it»
- [x] 4.4 Editor: the select for both types, kept between them; test «Price source kept between types»
- [x] 4.5 Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «Market prices in a link» on the wide and the phone layout
- [x] 5.2 Both cards by market prices: added in the editor, saved, reloaded, equal figures

## 6. Docs sync

- [x] 6.1 `domain-model.md`: conversion by market prices, valuation, net worth, the setting of the cards
