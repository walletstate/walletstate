## Context

`GET /api/admin/prices` (`AdminPricesEndpoints.listMarketPrices`) shares `PriceQuery` with the
wallet route `GET /api/prices`; `asset` is required, and `MarketPrices.list` reads
`PricesQueries.storedRecords(asset, counter, page)` in a system transaction, keyed by
`PriceKey(at, sourceRank, id)`. `prices` has the indexes `prices_key (wallet_id, base_id,
quote_id, at)`, `prices_pair (base_id, quote_id, at DESC)` and `prices_by_quote (quote_id,
base_id, at DESC)`. On the web, market prices are shown and edited on the global asset page by
`ws-price-card` (`scope="market"`) with `PriceDialog` and `DeletePriceDialog`, which always work
from one asset's point of view. Admin pages show times in `Wallets.zone` (the current wallet's
zone, else the browser's). The ledger filter UI (`ui/ledger-filter`) has `ws-check-tree`
(multi-select with search) and `ws-period-choice` (date range).

## Goals / Non-Goals

**Goals:**
- One list endpoint for all market prices with side and range filters; the admin asset page
  keeps working unchanged.
- An admin page with the table, filters in the address, paging and the existing price dialogs.

**Non-Goals:**
- Manual or derived prices of wallets in the admin list (§III: no cross-wallet reads).
- Which price job wrote a price (prices do not record it), a «latest only» view, export.
- Bulk edit or delete.

## Decisions

**1. A query type of its own for the admin list.** `AdminPriceQuery(asset, counter, base:
List, quote: List, from, to, limit, cursor)` replaces `PriceQuery` on `listMarketPrices`;
`GET /api/prices` keeps `PriceQuery` with `asset` required. `PriceBodyValidation.adminList`
produces `MarketPriceFilter(asset, counter, bases, quotes, from, to, page)` and reports every
invalid parameter at once (`counter` without `asset`, reported as `asset` being required; `to` before `from`; a malformed instant; more than 50 distinct ids; `limit`).
`MarketPrices.list` takes `MarketPriceFilter`. Alternative — make `asset` optional in the shared
`PriceQuery` — rejected: the wallet route would then need a rule that `asset` is required only
there.

**2. `from` / `to` are instants, not dates.** The wallets module has no zone for an admin request
(no wallet; the market-data zone belongs to `marketdata`, §XI), so the API takes the half-open
range `[from, to)` as instants and the web turns «Дата з» / «Дата по» into the start of `from`
and the start of the day after `to` in `Wallets.zone`, the zone the page shows times in. This
differs from the ledger filter's `from` / `to` dates, which resolve in the wallet's zone on the
server; the admin list has no such zone.

**3. One Quill query, filters as lifted flags.** As `storedRecords` does today: `wallet_id IS
NULL`, then `(!hasAsset || base = asset || quote = asset)`, the counter condition,
`(!hasBases || base IN (bases))`, `(!hasQuotes || quote IN (quotes))`, `(!hasFrom || at >=
from)`, `(!hasTo || at < to)`, keyset paging on `(at, id)` descending (the source rank is
constant for market prices; `PriceKey` keeps it so cursors stay one type). Unknown ids in
`base`/`quote` simply match nothing, so no asset lookup is needed for them; `asset`/`counter`
keep the visibility check and `AssetNotFound`. Index: the unfiltered and range-only queries
order by `at` over all market rows; a partial index `prices_market_at ON prices (at DESC, id
DESC) WHERE wallet_id IS NULL` serves them. It goes into a new migration
`V0.2.0__market_prices_at.sql` in `wallets` (V0.1.0 is released and frozen, §VIII).

**4. Web page `features/admin/market-prices-page`.** Route `/admin/prices` under the admin shell,
side-bar link «Ринкові ціни» right after «Глобальні активи». State from the query
params (`base`, `quote`, `from`, `to` as dates) through the router, like the ledger screen;
data through a page-scoped `MarketPricesStore` (signals, like `PricesStore` and `EntriesStore`) on `api.listMarketPrices` with `cursor` for «Показати ще». Filters:
two `ws-check-tree` pickers over the global assets (`listGlobalAssets` with archived, one flat
group per type), and two date fields (`ws-field` with `type="date"`) — `ws-period-choice` offers
wallet presets that do not fit here. On the phone the filters move into `ws-filter-sheet` behind
`ws-filters-button`, as on the entries list. Table on wide layouts; cards (`ws-row`) on the
phone.

**5. The price dialog gains an asset step.** `PriceDialogData.asset` becomes optional; without
it the dialog shows «Актив» (a picker of active global assets) first and then the usual fields
from that asset's point of view. «Змінити» (the word of the asset page's price card) from the table opens the dialog with the row's base as
`asset`, so it looks the same as on that asset's page. `DeletePriceDialog` is reused as is.
After a save or delete the page reloads its first page with the same filters.

**6. Mockup** in `design/admin-prices/mockup/`: `list-1600` (filters set), `list-phone-dark`,
`filters-phone`, `empty-1600`, `no-results-1600`, `add-dialog-1600` (with «Актив»); the wide pages are
1600 px because the filter column appears from a 1176 px page, like the entries list.

## Risks / Trade-offs

- [Many market prices (≈100 cryptos × years of days)] → keyset paging and the partial index
  keep each page cheap; the asset pickers only send ids.
- [`IN` lists of up to 50 ids each] → bounded by validation.
- [Dates in the browser's zone vs prices at midnight of the market-data zone] → a price at
  00:00 Kyiv shows and filters as that day for an admin in Kyiv; elsewhere it may fall on the
  previous evening, which the table shows with its time, so it is visible why.
- [Changing the shared `PriceDialog`] → the asset step appears only when no asset is passed;
  existing unit tests of the dialog cover the other modes.
