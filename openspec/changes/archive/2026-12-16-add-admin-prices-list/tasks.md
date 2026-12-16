# Tasks

## 1. Design

- [x] 1.1 Start `design/admin-prices/` with `tools/design/new_mockup.py` (pages `list-1600`, `list-phone-dark`, `filters-phone`, `empty-1600`, `no-results-1600`, `add-dialog-1600`) and draw them from `design/prices/mockup/admin-prices.html` and the entries filter mockups, with made-up prices
- [x] 1.2 Fill in the README, run `node tools/check-mockups.mjs`, look at every page
- [x] 1.3 Owner's approval (gate 2); set the README status and update `design/mockups.md`

## 2. Contract

- [x] 2.1 `AdminPriceQuery` (asset, counter, repeated base and quote, from, to, limit, cursor) and `MarketPriceFilter` in `wallets.api`; `PriceBodyValidation.adminList` with every rule of «Market prices admin list»
- [x] 2.2 `listMarketPrices` takes `AdminPriceQuery`; `MarketPrices.list` takes `MarketPriceFilter`; `GET /api/prices` keeps `PriceQuery`
- [x] 2.3 `sbt updateContract` (the probe OpenAPI snapshot did not change)

## 3. Backend

- [x] 3.1 Migration `wallets/V0.2.0__market_prices_at.sql`: partial index `prices_market_at ON prices (at DESC, id DESC) WHERE wallet_id IS NULL`
- [x] 3.2 Market prices query with the asset, counter, base, quote and range filters and keyset paging; `MarketPricesLive.list` keeps `AssetNotFound` for `asset` and `counter`
- [x] 3.3 Validation unit tests: «Invalid parameters are reported together» (counter without asset, `from` ≥ `to`, more than 50 ids, limit)
- [x] 3.4 Service test (Testcontainers): «All market prices» — market only, newest first, a wallet's manual price excluded
- [x] 3.5 Service test: «Filtered by the sides of the pair»
- [x] 3.6 Service test: «Filtered by a range» (`from` inclusive, `to` exclusive)
- [x] 3.7 Service test: «Unknown id in a side filter» returns an empty page
- [x] 3.8 Service test: «Paging through all prices» (120 prices → 50, 50, 20, no repeats)
- [x] 3.9 Route test: «Member cannot list market prices» (`403`); existing admin asset page list with `asset` still passes

## 4. Web

- [x] 4.1 `PriceDialog`: optional `asset`; without it the «Актив» step (active global assets), then the usual fields; unit tests for both modes
- [x] 4.2 `features/admin/market-prices-page`: route `/admin/prices`, admin side-bar link «Ринкові ціни», filters in the query params, page-scoped `MarketPricesStore` on `listMarketPrices`, «Показати ще»
- [x] 4.3 Filters: «З активів» / «В активи» (`ws-check-tree` over global assets, archived included), «Дата з» / «Дата по» resolved in `Wallets.zone` to `[from, to)`, «Скинути фільтри»; phone filter sheet
- [x] 4.4 Table (wide) and cards (phone); «Додати ціну», «Змінити», «Видалити» with the price dialogs, refreshing the list after a change
- [x] 4.5 Loading, empty, no-results and error states; Ukrainian translations of every new text
- [x] 4.6 Unit tests: «Admin opens the market prices page», «Nothing matches», «Empty table», filters written to and read from the address

## 5. E2E

- [x] 5.1 «Admin filters by assets and dates» (and the filters survive a reload)
- [x] 5.2 «Admin corrects a price» (the change is seen on the global asset page)
- [x] 5.3 «Admin adds and deletes a price»
- [x] 5.4 «Non-admins do not reach the page»

## 6. Docs sync

- [x] 6.1 `domain-model.md`: the admin list of market prices and the new index in the data model
- [x] 6.2 `design/mockups.md`: the «Ринкові ціни» admin screen

## Workflow follow-up

- Archive the change with `/openspec-archive-change` (merges the delta into `openspec/specs/wallets-prices/spec.md`).
