# wallets-prices Specification

## Purpose

Prices between assets in the `wallets` module: global market prices written by administrators (and later by `marketdata`), manual prices of a wallet, and derived prices computed from the wallet's exchanges; the single conversion rule (nearest at-or-before, inverse, one pivot hop, unconverted never zero) published through `wallets.api`; valuation of balance-sheet accounts in the reporting currency; Row-Level Security on `prices`; and the price table on the asset page, net worth on the accounts screen and market prices on the admin asset page.

## Requirements

### Requirement: Price fields and validation
A `Price` ([domain-model.md](../../../../project/architecture/domain-model.md#price)) SHALL say
that one unit of `base` is worth `value` units of `quote` at the instant `at`, and SHALL have
`id` (null for a derived price), `base` and `quote` (`AssetId`s), `at`, `value` and `source`
(`Market` | `Manual` | `Derived`); a derived price SHALL also carry the `entry` it comes from.
The API SHALL NOT expose the wallet a price belongs to.

| Field | Rule |
| --- | --- |
| `base`, `quote` | different assets |
| `value` | greater than zero, full precision |
| `at` | an instant; at most one price per source, pair (in that direction) and instant — per wallet for `Manual`, globally for `Market` |

`Market` prices are global and visible to every wallet. `Manual` prices belong to one wallet.
`Derived` prices are not stored: they are computed from the wallet's entries (see **Derived
prices**). Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (400).

#### Scenario: Invalid fields together
- **WHEN** a member posts a manual price with `base` equal to `quote` and `value` 0
- **THEN** the response is `400` with `ValidationFailed` naming both fields, and nothing is stored

### Requirement: Manual prices
Wallet routes SHALL manage the current wallet's manual prices:
`POST /api/prices` with `{ base, quote, at, value }` creates one and returns it (`201`);
`PUT /api/prices/{priceId}` replaces those fields (`200` with the price);
`DELETE /api/prices/{priceId}` deletes it (`204`). On create, and on update for an asset the
request changes, `base` and `quote` SHALL be active wallet assets of the current wallet whose
catalogue assets are active. A price that does not exist, is a market price or belongs to
another wallet SHALL be `PriceNotFound` (404).

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (400),
`PriceNotFound` (404), `PriceAssetNotEnabled` (409), `PriceTaken` (409, a manual price for the
same pair and instant exists).

#### Scenario: Member prices a custom asset
- **GIVEN** W has enabled the custom asset «Квартира» and UAH
- **WHEN** a member posts `{ base: Квартира, quote: UAH, at: 2026-01-01T00:00Z, value: 3 200 000 }`
- **THEN** the response is `201` with source `Manual`, and reading Квартира's prices returns it

#### Scenario: Asset not enabled
- **WHEN** a member posts a manual price whose quote is a global asset W has not enabled
- **THEN** the response is `409` with `PriceAssetNotEnabled`

#### Scenario: Same pair and instant
- **GIVEN** a manual price Квартира → UAH at 2026-01-01T00:00Z
- **WHEN** a member posts another for the same pair and instant
- **THEN** the response is `409` with `PriceTaken`; the inverse pair UAH → Квартира at that instant is accepted

#### Scenario: Price of another wallet or a market price
- **WHEN** a member updates or deletes a price of another wallet, or a market price
- **THEN** the response is `404` with `PriceNotFound`, and nothing changes

#### Scenario: Price kept after its asset is disabled
- **GIVEN** a manual price whose base W has since disabled
- **WHEN** a member updates only its value
- **THEN** the response is `200`

### Requirement: Market prices
Admin routes SHALL manage market prices for users with the `Admin` role:
`GET /api/admin/prices` lists them (see **Market prices admin list**), `POST /api/admin/prices`
creates one (`201`), `PUT /api/admin/prices/{priceId}` replaces it (`200`) and
`DELETE /api/admin/prices/{priceId}` deletes it (`204`). `base` and `quote` SHALL be active
global assets; on update, an asset the request leaves unchanged may have been retired since. `wallets.api` SHALL offer the same writes, and a batch upsert by
`(base, quote, at)`, to other modules (`marketdata`).

Declared errors: `ValidationFailed` (400), `PriceNotFound` (404), `PriceAssetNotGlobal` (409,
an asset that is custom or retired), `PriceTaken` (409). A caller without the `Admin` role gets
`403`.

#### Scenario: Administrator adds a market price
- **GIVEN** global assets BTC and USD
- **WHEN** an administrator posts `{ base: BTC, quote: USD, at: T, value: 91 000 }`
- **THEN** the response is `201` with source `Market`, and every wallet that reads BTC's prices sees it

#### Scenario: Custom asset in a market price
- **WHEN** an administrator posts a market price whose base is a custom asset
- **THEN** the response is `409` with `PriceAssetNotGlobal`

#### Scenario: Member cannot write market prices
- **WHEN** a member without the `Admin` role posts to `/api/admin/prices`
- **THEN** the response is `403`

### Requirement: Derived prices
For the current wallet, every current entry whose postings on the `Conversion` system account
involve exactly two assets with a non-zero sum (an asset whose `Conversion` postings net to zero
in the entry does not count) SHALL yield one derived price at the entry's `datetime`. Its `base`
is the asset whose `Conversion` sum is positive (what was given), its `quote` is the other, and
its `value` is the absolute ratio of the quote's sum to the base's sum. Entries with one asset
or more than two assets on `Conversion` yield none. A derived price SHALL change and disappear
with its entry, and is never written through the API.

#### Scenario: Exchange yields a rate
- **GIVEN** an `Exchange` from Bank UAH 91 800 UAH to Bank USD 2 000 USD at T
- **WHEN** a member reads USD's prices
- **THEN** there is a `Derived` price UAH → USD with value 2 000 / 91 800 at T, carrying the entry

#### Scenario: Edited and deleted exchange
- **WHEN** a member changes that exchange to 2 100 USD, and later deletes it
- **THEN** the derived price shows 2 100 / 91 800, and then is gone

### Requirement: Read prices
`GET /api/prices?asset=<id>&counter=<id>&source=<source>&cursor=<cursor>&limit=<n>` (wallet route) SHALL
return, newest first (by `at`, then source — manual, derived, market — and id), the prices visible to the current wallet in
which `asset` is the base or the quote: its manual prices, its derived prices and market
prices. `counter` restricts it to prices whose other asset is `counter`, and `source` (`Market`, `Manual`, `Derived`; repeatable)
to prices of these sources; an unknown one is `ValidationFailed` (400). The response is a page
(`limit` 1–100, default 50) with a cursor for the next page. An asset the wallet cannot see is
`AssetNotFound` (404).

#### Scenario: All sources on one page
- **GIVEN** USD has a market price BTC → USD, a manual price Квартира → USD and a derived price UAH → USD in W
- **WHEN** a member of W reads USD's prices
- **THEN** all three are returned newest first, each with its source; another wallet's manual and derived prices are not

#### Scenario: Market prices only
- **GIVEN** the prices of «All sources on one page»
- **WHEN** a member of W reads USD's prices with `source` `Market`, and then with `Manual` and `Derived` together
- **THEN** the first answer is the market price, and the second the other two, newest first

#### Scenario: Pages of one source
- **GIVEN** 60 market prices of a fund and an exchange between each two of them
- **WHEN** a member reads its prices with `source` `Market` and `limit` 50, and then the next page
- **THEN** the pages have 50 and 10 market prices, none repeated or missed

### Requirement: Conversion
The system SHALL convert an amount of asset A into asset B at instant T for a wallet, using the
prices visible to it, in this order:

1. **Identity**: if A = B the amount is unchanged.
2. **Pair**: otherwise take the price with the latest `at` at-or-before T among the prices
   A → B and B → A of every source. A → B multiplies by `value`, and B → A divides by it. When
   prices share that latest instant, `Manual` wins over `Derived`, `Derived` over `Market`, and
   direct over inverse.
3. **One pivot**: otherwise, for each pivot P in order that is neither A nor B, convert A → P and
   P → B, each by step 2 at T; the first P for which both legs have a price is used.
4. **Two pivots**: otherwise, for each ordered pair of different pivots P1, P2 (by P1's place in
   the order, then P2's) neither of which is A or B, convert A → P1, P1 → P2 and P2 → B, each by
   step 2 at T; the first pair for which all three legs have a price is used.
5. **No path**: otherwise the amount is **unconverted**. It is reported with its asset, and
   never as zero or as an error.

Full precision is kept throughout; rounding is display only. The pivots are, in order, the active
global assets with identifier `iso4217` equal to the codes of `PRICES_PIVOTS` (a comma-separated
list, default `USD,UAH`; blanks and repeats are ignored); a code with no such asset is left out,
and with no pivot steps 3 and 4 are skipped. `wallets.api` SHALL publish conversion of many
amounts at one instant.

#### Scenario: Nearest at-or-before
- **GIVEN** USD → UAH market prices at T−2 (41.0) and T−1 (41.5) and at T+1 (42.0)
- **WHEN** 100 USD is converted to UAH at T
- **THEN** the result is 4 150 UAH

#### Scenario: Inverse price
- **GIVEN** only a UAH → USD price 0.025 at or before T
- **WHEN** 100 USD is converted to UAH at T
- **THEN** the result is 4 000 UAH

#### Scenario: A fresher market price beats an old exchange
- **GIVEN** a derived UAH → USD price from an exchange at T−30 and a market USD → UAH price at T−1
- **WHEN** USD is converted to UAH at T
- **THEN** the market price is used

#### Scenario: Through the pivot
- **GIVEN** pivots USD, UAH, market prices BTC → USD 91 000 and USD → UAH 41.5, and no price between BTC and UAH
- **WHEN** 0.1 BTC is converted to UAH at T
- **THEN** the result is 377 650 UAH

#### Scenario: Between two currencies priced in hryvnias
- **GIVEN** pivots USD, UAH, market prices USD → UAH 41.5 and EUR → UAH 48.14, and no price between EUR and USD
- **WHEN** 100 EUR is converted to USD at T
- **THEN** the result is 116 USD, through UAH

#### Scenario: A manual price in hryvnias valued in another currency
- **GIVEN** pivots USD, UAH, a manual price «Квартира» → UAH 3 320 000 and a market price USD → UAH 41.5
- **WHEN** 1 «Квартира» is converted to USD at T
- **THEN** the result is 80 000 USD

#### Scenario: Through both pivots
- **GIVEN** pivots USD, UAH, market prices BTC → USD 91 000, USD → UAH 41.5 and EUR → UAH 48.14, and no price between BTC and EUR or between EUR and USD
- **WHEN** 0.1 BTC is converted to EUR at T
- **THEN** the result is 9 100 × 41.5 / 48.14 EUR (BTC → USD → UAH → EUR), kept at full precision

#### Scenario: The first pivot first
- **GIVEN** pivots USD, UAH, and for asset X the prices X → USD 2, USD → EUR 0.9, X → UAH 90 and UAH → EUR 0.021
- **WHEN** 1 X is converted to EUR at T
- **THEN** the result is 1.8 EUR, through USD

#### Scenario: One pivot before two
- **GIVEN** pivots USD, UAH, and for asset X the prices X → USD 2, USD → UAH 41.5, X → UAH 90 and UAH → EUR 0.021, and no price between USD and EUR
- **WHEN** 1 X is converted to EUR at T
- **THEN** the result is 1.89 EUR, through UAH alone, not 1.743 EUR through USD and UAH

#### Scenario: A pivot missing from the catalogue
- **GIVEN** `PRICES_PIVOTS` is `USD,UAH`, no active global asset has `iso4217` UAH, and market prices EUR → UAH and USD → UAH exist
- **WHEN** EUR is converted to USD at T
- **THEN** the amount comes back unconverted, in EUR

#### Scenario: No path
- **GIVEN** a custom asset with no price at or before T
- **WHEN** it is converted to UAH at T
- **THEN** the amount comes back unconverted, in its own asset

### Requirement: Valuation
`GET /api/valuation?at=<instant>&in=<assetId>&prices=<all|market>` (wallet route; `at` defaults to now, `in` to the
wallet's reporting currency, `prices` to `all`) SHALL take the balances at `at` of the current wallet's `Asset` and
`Liability` accounts and convert each into `in` by **Conversion**, or with `prices=market` by **Conversion by market prices**. It SHALL return
`{ asset, at, total, unconverted, ownPriced, accounts }`:
- `accounts` holds `{ account, total, unconverted, ownPriced, assets }` per account that has a balance;
- `assets` of an account lists `{ asset, amount, value }` for each asset with a balance other than zero, ordered by id: the balance and what it is worth in `in`, null when it has no price;
  the values of an account add up to its `total`;
- `total` is the sum of the converted amounts;
- `unconverted` lists `{ asset, amount }` summed per asset, without an asset whose balances cancel out;
- `ownPriced` lists the ids of the assets with a balance other than zero that fell back to all prices; it is empty with `all`.

With no `in` and no reporting currency the response is `ValuationAssetRequired` (409). An `in`
the wallet cannot see is `AssetNotFound` (404). Another value of `prices` is `ValidationFailed` (400) naming it.

#### Scenario: Net worth in the reporting currency
- **GIVEN** reporting currency UAH, Mono Black 4 189.26 UAH, Bank USD 2 000 USD, a credit card −5 000 UAH, and USD → UAH 41.5
- **WHEN** a member reads the valuation
- **THEN** the total is 82 189.26 UAH, Bank USD is valued at 83 000 UAH, and nothing is unconverted

#### Scenario: Unpriced balance stays apart
- **GIVEN** an account holding 1 «Квартира» with no price
- **WHEN** a member reads the valuation
- **THEN** that account's total leaves it out, and both its `unconverted` and the top-level `unconverted` hold 1 Квартира

#### Scenario: No reporting currency
- **GIVEN** W has no reporting currency
- **WHEN** a member reads the valuation without `in`
- **THEN** the response is `409` with `ValuationAssetRequired`

#### Scenario: Valued by market prices
- **GIVEN** 10 units of the global fund «Fund A», its market price 100 UAH of yesterday, and an exchange of today at 104 UAH each
- **WHEN** a member reads the valuation, and then with `prices=market`
- **THEN** the first total is 1 040 UAH and the second 1 000 UAH, and `ownPriced` is empty in both

#### Scenario: Own price named per account
- **GIVEN** a brokerage account with 10 units of a global bond priced only by an exchange at 1 050 UAH, and a bank account with 500 UAH
- **WHEN** a member reads the valuation with `prices=market`
- **THEN** the total is 11 000 UAH, and the bond is in `ownPriced` of the answer and of the brokerage account, not of the bank account

#### Scenario: Other wallets' prices
- **GIVEN** a global bond without market prices, held in W without a price and exchanged in wallet X
- **WHEN** a member of W reads the valuation with `prices=market`
- **THEN** the bond is in `unconverted`, and nothing of X is used

#### Scenario: Assets of an account
- **GIVEN** a brokerage account with 1 000 UAH, 10 units of «Fund A» at 100 UAH and 1 «Квартира» without a price
- **WHEN** a member reads the valuation in UAH
- **THEN** its `assets` are UAH with 1 000 worth 1 000, «Fund A» with 10 worth 1 000 and «Квартира» with 1 and a null value, and its total is 2 000 UAH

#### Scenario: Assets by market prices
- **GIVEN** 10 units of «Fund A», its market price 100 UAH of yesterday, and an exchange of today at 104 UAH each
- **WHEN** a member reads the valuation with `prices=market`
- **THEN** «Fund A» in `assets` is worth 1 000 UAH

### Requirement: Price isolation in the database
The `prices` table SHALL be protected by RLS:
- a wallet transaction sees and writes only its own manual prices and reads market prices;
- only a transaction without a wallet writes market prices;
- an index SHALL serve the at-or-before lookup by pair.

#### Scenario: Other wallets' prices invisible
- **GIVEN** wallets W and X each have a manual price
- **WHEN** a raw query in W's transaction selects all prices
- **THEN** it returns W's manual prices and the market prices, not X's

#### Scenario: Wallet cannot write a market price
- **WHEN** a raw insert in W's transaction writes a price without a wallet
- **THEN** the database refuses it

### Requirement: Asset prices on the asset page
The asset page SHALL show a «Ціни» table of the asset's prices, newest first, with date,
counter-asset, value and source («ринкова», «ручна», «з обміну» linking to the entry), loading
more on demand and offering a filter by counter-asset with every asset it has a price against, and
a choice of sources. A price SHALL be shown in the direction
whose value is at least 1 (`1 $ = 41,52 ₴`, `1 BTC = 91 000 $`); on a phone the table becomes a
list. Members SHALL add, edit and delete manual
prices there in a dialog with the counter-asset, the direction, the date and time, and the
value. Field errors and `PriceTaken` SHALL appear on their fields. Market and derived prices are
read-only. A custom asset with no price SHALL show a hint that it has no value until it is
priced.

The choice of sources SHALL be a switch for each source the asset has a price from, shown when there are at least two, all on whenever the page is opened. It governs the table and
the chart together with the filter by counter-asset, and never the value of the asset. The last switch that is on SHALL stay on. Adding a manual price while «ручна» is off SHALL turn it on.
A source that is new to the asset is on. When fewer than two sources are left, or none of those that are on has a price any more, all are on again.
When no price matches, the table SHALL say that there are none from the chosen sources. The administration page has no such choice: its prices are all market ones.

#### Scenario: Last source stays on
- **GIVEN** only «ринкова» is on
- **WHEN** a member presses it
- **THEN** it stays on, and is announced as unavailable to turn off

#### Scenario: One source
- **GIVEN** an asset with market prices only
- **WHEN** a member opens its page
- **THEN** there is no choice of sources

#### Scenario: Nothing from the chosen sources
- **GIVEN** a crypto asset with market prices in USD and an exchange in UAH only
- **WHEN** a member chooses «USD» and leaves only «з обміну» on
- **THEN** the chart and the table say that there are no prices from the chosen sources, and both filters stay

#### Scenario: First manual price
- **GIVEN** an asset with market prices and exchanges, and «з обміну» off
- **WHEN** a member adds its first manual price
- **THEN** «ручна» appears and is on, the table and the chart show the price, and «з обміну» stays off

#### Scenario: The only source left on loses its last price
- **GIVEN** an asset with market prices and one manual price, and only «ручна» on
- **WHEN** a member deletes the manual price
- **THEN** there is no choice of sources, and the table lists the market prices

#### Scenario: Manual price while manual ones are off
- **GIVEN** «ручна» is off
- **WHEN** a member adds a manual price
- **THEN** «ручна» is on and the price is at its place in the table

#### Scenario: Member adds a manual price
- **WHEN** a member adds a price for «Квартира» in UAH on the asset page
- **THEN** it appears at the top of the table with the source «ручна»

#### Scenario: Counter-asset beyond the first page
- **GIVEN** an asset with daily prices in USD and one price in UAH of last year
- **WHEN** a member opens its page
- **THEN** the filter offers «USD» and «UAH» before older prices are loaded

### Requirement: Valuation on the accounts screen
When the wallet has a reporting currency, the accounts screen SHALL show:
- each account's value in it next to its balances;
- each folder's sum;
- the net worth above the tree, with what is unconverted listed beside it and linking to the
  asset to price.

Without a reporting currency it SHALL offer to choose one on «Налаштування», where the
reporting currency is set, instead.

#### Scenario: Net worth shown
- **GIVEN** reporting currency UAH and the balances of the **Valuation** scenario
- **WHEN** a member opens «Рахунки»
- **THEN** the net worth shows 82 189.26 ₴ and Bank USD shows ≈ 83 000 ₴

### Requirement: Market prices on the admin page
An admin page per global asset (`admin/assets/:assetId`, opened from the global-asset list)
SHALL show the asset's fields and its market prices, and let administrators add, edit and
delete them, like manual prices on the asset page.

#### Scenario: Administrator adds a market price in the UI
- **WHEN** an administrator adds BTC → USD 91 000 on the admin page
- **THEN** it appears in BTC's market prices, and members see it on their BTC asset page as «ринкова»

### Requirement: Market prices admin list
`GET /api/admin/prices` SHALL return market prices only (never a wallet's manual or derived
prices), newest first (by `at`, then id), as a page (`limit` 1–100, default 50) with a cursor for
the next page. Every parameter is optional, and the given ones SHALL all hold for a returned
price:

| Parameter | Rule | Matches a price when |
| --- | --- | --- |
| `asset` | an asset id | `asset` is its base or its quote |
| `counter` | an asset id; needs `asset` (without it `asset` is reported as required) | the other side of the pair is `counter` |
| `base` | repeated asset ids, at most 50 different ones | its base is one of them |
| `quote` | repeated asset ids, at most 50 different ones | its quote is one of them |
| `from` | an instant | `at` ≥ `from` |
| `to` | an instant; not before `from` when both are given (equal ones match nothing) | `at` < `to` |

Without parameters the list holds every market price. Invalid parameters, a malformed instant
included, SHALL be reported together as `ValidationFailed` (400), each naming its parameter. An `asset` or `counter` that is
not a visible global asset SHALL be `AssetNotFound` (404), as before; an id in `base` or `quote`
that is not a global asset SHALL match nothing and is not an error. A caller without the `Admin`
role gets `403`.

#### Scenario: All market prices
- **GIVEN** market prices BTC → USD at T1, USD → UAH at T2 and EUR → UAH at T3, with T1 < T2 < T3, and a wallet's manual price Квартира → UAH
- **WHEN** an administrator reads `GET /api/admin/prices`
- **THEN** the three market prices are returned in the order EUR → UAH, USD → UAH, BTC → USD, and the manual price is not

#### Scenario: Filtered by the sides of the pair
- **GIVEN** the market prices of the previous scenario
- **WHEN** an administrator reads `GET /api/admin/prices?base=USD&base=EUR&quote=UAH`
- **THEN** EUR → UAH and USD → UAH are returned, and BTC → USD is not

#### Scenario: Filtered by a range
- **GIVEN** market prices at 2026-11-30T22:00Z, 2026-12-01T22:00Z and 2026-12-02T22:00Z
- **WHEN** an administrator reads `GET /api/admin/prices?from=2026-12-01T00:00:00Z&to=2026-12-02T22:00:00Z`
- **THEN** only the price at 2026-12-01T22:00Z is returned

#### Scenario: Invalid parameters are reported together
- **WHEN** an administrator reads `GET /api/admin/prices?counter=1001&from=2026-12-02T00:00:00Z&to=2026-12-01T00:00:00Z&limit=0`
- **THEN** the response is `400` with `ValidationFailed` naming `asset` (required with `counter`), `to` and `limit`

#### Scenario: Unknown id in a side filter
- **WHEN** an administrator reads `GET /api/admin/prices?base=<an id that is not a global asset>`
- **THEN** the response is `200` with an empty page

#### Scenario: Paging through all prices
- **GIVEN** 120 market prices
- **WHEN** an administrator reads the list and follows its cursor
- **THEN** the pages hold 50, 50 and 20 prices, each price once, newest first

#### Scenario: Member cannot list market prices
- **WHEN** a user without the `Admin` role reads `GET /api/admin/prices`
- **THEN** the response is `403`

### Requirement: Market prices admin page
The web app SHALL have an admin page «Ринкові ціни» (route `/admin/prices`, an item of the admin
side bar, see `design/admin-prices/`) with a table of market prices, newest first: date and time,
the pair as «base → quote» (icons and tickers, each linking to its global asset page), and the
value in the quote asset. Above the table SHALL be the filters «Дата з» and «Дата по» (dates; the
range covers from the start of «Дата з» to the end of «Дата по» in the zone the page shows times
in) and «З активів» and «В активи» (several global assets each, archived ones included), and
«Скинути фільтри» while any is set. The filters SHALL be kept in the page address, so reloading
or sharing it shows the same selection. «Показати ще» loads the next page. «Додати ціну» and, on
each row, «Змінити» and «Видалити» SHALL use the same dialogs as the market prices on the
global asset page; opened from «Додати ціну», the price dialog SHALL first ask for the asset
being priced («Актив», an active global asset), seen from which it then works as on that asset's
page, and a saved or deleted price SHALL update the table without reloading the page. The page SHALL have loading, empty («Ринкових цін ще немає»), no-results
(«Немає цін за цими фільтрами», with «Скинути фільтри») and error states, on wide and phone
layouts (on the phone each price is a card). A non-admin opening the route SHALL be sent to the
home page.

#### Scenario: Admin opens the market prices page
- **WHEN** an administrator chooses «Ринкові ціни» in the admin side bar
- **THEN** the latest market prices of all global assets are listed, newest first

#### Scenario: Admin filters by assets and dates
- **WHEN** an administrator sets «З активів» to USD and EUR, «В активи» to UAH, «Дата з» 1 December and «Дата по» 7 December
- **THEN** only USD → UAH and EUR → UAH prices of those days are listed, and the address keeps the filters after a reload

#### Scenario: Nothing matches
- **WHEN** the filters match no price
- **THEN** «Немає цін за цими фільтрами» is shown, and «Скинути фільтри» brings back the full list

#### Scenario: Admin corrects a price
- **WHEN** an administrator presses «Змінити» on BTC → USD, changes the value to 92 500 and saves
- **THEN** the row shows 92 500, and the same price on BTC's global asset page shows it too

#### Scenario: Admin adds and deletes a price
- **WHEN** an administrator adds EUR → USD 1.08 with «Додати ціну», then deletes it with «Видалити» and confirms
- **THEN** the price appears in the table, and after the deletion it is gone

#### Scenario: Empty table
- **WHEN** an administrator opens the page while there are no market prices
- **THEN** «Ринкових цін ще немає» is shown with «Додати ціну»

#### Scenario: Non-admins do not reach the page
- **WHEN** a user with the `User` role navigates to `/admin/prices`
- **THEN** the route lands on the home page

### Requirement: Valuation in any currency
Valuation (see **Valuation**) SHALL use the conversion with every pivot, so a wallet whose
reporting currency or requested `in` is UAH, USD or EUR gets one total for balances in any of
them, in assets priced against either pivot (crypto in USD, funds and bonds in UAH) and in
custom assets priced manually against a pivot.

#### Scenario: Net worth in euros
- **GIVEN** pivots USD, UAH, reporting currency EUR, accounts holding 41 500 UAH, 1 000 USD, 0.1 BTC and 10 units of a fund, and market prices USD → UAH 41.5, EUR → UAH 48.14, BTC → USD 91 000 and fund → UAH 1 000
- **WHEN** a member reads the valuation
- **THEN** every account is converted into EUR and nothing is unconverted

### Requirement: Conversion at many instants
The system SHALL convert many amounts, each at its own instant, into one asset within one request. Every
result SHALL equal what **Conversion** gives for that amount at that instant, the choice of
prices, pivots and unconverted amounts included. The prices SHALL be read once for the whole span of instants,
not once per instant, and no rate is stored.

#### Scenario: The same as one by one
- **GIVEN** manual, derived and market prices of several pairs at different instants, pivots among them
- **WHEN** amounts of several assets are converted at many instants at once
- **THEN** each result equals the conversion of that amount alone at its instant

#### Scenario: Price before the span
- **GIVEN** the only price USD → UAH is 41 on 1 October
- **WHEN** 100 USD of 5 November and 100 USD of 20 November are converted to UAH
- **THEN** both are 4 100 UAH

#### Scenario: First price inside the span
- **GIVEN** the first price of «Квартира» is set on 10 November
- **WHEN** amounts of it on 5 and 15 November are converted
- **THEN** the first comes back unconverted and the second is converted

### Requirement: Conversion by market prices
The system SHALL also convert by market prices: by the steps of **Conversion** over the **allowed** prices only. A price between
two global assets is allowed when its source is `Market`; a price with a custom asset on either side is allowed whatever its source.
When these steps give no path, the amount SHALL be converted by **Conversion** over all prices and reported as valued by own prices; when
that has no path either, it is unconverted. An amount in the target asset itself is never reported so. The rule holds for one instant and
for many (**Conversion at many instants**), and an instant uses no later price.

#### Scenario: Own exchange left out
- **GIVEN** a market price USD → UAH 41.5 at T−2 and a derived one of 42.3 at T−1
- **WHEN** 100 USD is converted to UAH at T by market prices
- **THEN** the result is 4 150 UAH, and it is not reported as valued by own prices

#### Scenario: Manual price of a global asset left out
- **GIVEN** a global fund with a market price of 100 UAH at T−2 and a manual one of 110 UAH at T−1
- **WHEN** 1 unit is converted to UAH at T by market prices
- **THEN** the result is 100 UAH

#### Scenario: Market path before an own pair price
- **GIVEN** pivots USD, UAH, market prices BTC → USD 90 000 and USD → UAH 41.5, and a derived price BTC → UAH 3 000 000
- **WHEN** 0.1 BTC is converted to UAH by market prices
- **THEN** the result is 373 500 UAH, through USD

#### Scenario: Custom asset through a market rate
- **GIVEN** a manual price «Квартира» → USD 80 000, a market price USD → UAH 41.5 and a later derived one of 42.3
- **WHEN** 1 «Квартира» is converted to UAH by market prices
- **THEN** the result is 3 320 000 UAH, and it is not reported as valued by own prices

#### Scenario: No market price
- **GIVEN** a global bond whose only price is a derived one of 1 050 UAH
- **WHEN** 10 units are converted to UAH by market prices
- **THEN** the result is 10 500 UAH, reported as valued by own prices

#### Scenario: No price at all
- **WHEN** an asset without any price at or before T is converted by market prices
- **THEN** the amount comes back unconverted, and is not reported as valued by own prices

### Requirement: Price series
`GET /api/prices/series?asset=<id>&counter=<id>&source=<source>&from=<date>&to=<date>` (wallet route) SHALL return how the price of one unit of `asset` in `counter` changed,
as `{ asset, counter, counters, sources, step, period, opening, points }`. The prices are those of **Read prices** between the two assets, in either direction; each is
given as the price of `asset` in `counter`, a price stored the other way round as its inverse at full precision. Only direct prices count, never a path through a pivot.

- `source` (`Market`, `Manual`, `Derived`; repeatable) keeps only the prices of these sources in `opening`, `points` and the start of a series without `from`; without it every source counts.
- `counters` lists every asset that `asset` has a price against, the one with the newest price first, and `sources` every source it has a price from; both ignore `source`, and name what
  has only prices later than now too, as the list shows them, last among `counters`.
- Without `counter` the system SHALL take, among the `counters` with a price so far of the chosen sources, or, when none has one, among those with a price so far of any source, the wallet's reporting currency, else the first pivot of **Conversion**, else the first of them.
- `from` and `to` are local days of the wallet's zone, both inclusive and optional. The series ends today at the latest; without `from` it starts on the day of the
  first price. `period` is the dates used, or null when they hold no day or, without `from`, when there is no price.
- `step` is the shortest of the steps of a series (`wallets-analytics`, **Steps of a series**) that splits the period into at most 400, `day` without a period.
- A point is `{ from, to, at, value, source, entry }`: the days of its step inside the period and the last price in them, with its instant, source and, for a
  derived price, entry. Among prices of one instant the winner is that of **Conversion**. A step without a price SHALL have no point; nothing is interpolated or repeated.
- `opening` is the last price before the period, `{ at, value, source, entry }`, or null when there is none, without `from` or without a period.

A price later than the time of the request SHALL NOT be in `opening` or `points`.

Authorization: any member of the current wallet; manual and derived prices of other wallets are never read. Declared errors: `ValidationFailed` (Invalid, 400), for a
malformed parameter or an unknown `source`, `counter` equal to `asset` or `to` before `from`, all reported together; `AssetNotFound` (NotFound, 404), for an `asset` or `counter` the wallet
cannot see. An asset without prices, or with prices of the future only, is an answer without `counter` and points, not an error.

#### Scenario: Last price of a day
- **GIVEN** a fund with market prices of 100 UAH on 1 December and 101 UAH on 2 December at 00:00, and an exchange on 2 December at 14:00 at 103 UAH
- **WHEN** a member reads the series of 1–2 December in UAH
- **THEN** the points are 100 `Market` and 103 `Derived` with its entry

#### Scenario: The point is what conversion uses
- **WHEN** a member converts one unit at the end of a day that has a point
- **THEN** the result equals the value of the point of the series read without `source`

#### Scenario: Only market prices
- **GIVEN** the fund of «Last price of a day»
- **WHEN** a member reads the same days with `source` `Market`
- **THEN** the points are 100 and 101 `Market`, and `sources` are still `Market` and `Derived`

#### Scenario: Pair of the chosen sources
- **GIVEN** reporting currency UAH and a crypto asset with market prices in USD and only an exchange in UAH
- **WHEN** a member reads its series with `source` `Market` and without `counter`
- **THEN** `counter` is USD and `counters` are USD and UAH

#### Scenario: Unknown source
- **WHEN** a member reads the series, or the list of prices, with `source` `Bank`
- **THEN** the response is `400` with `ValidationFailed` naming `source`

#### Scenario: Days without a price
- **GIVEN** a fund priced on 1 and 10 December only
- **WHEN** a member reads 1–15 December
- **THEN** there are two points, of 1 and 10 December, and `period` is 1–15 December

#### Scenario: Price before the period
- **GIVEN** a price of 98 UAH on 20 November and 100 UAH on 5 December
- **WHEN** a member reads the series from 1 December
- **THEN** `opening` is 98 UAH of 20 November and the only point is 100 UAH

#### Scenario: Stored the other way round
- **GIVEN** a market price USD → UAH 40 and an exchange that gave a derived price UAH → USD 0.02 on the next day
- **WHEN** a member reads the series of USD in UAH
- **THEN** the points are 40 and 50 UAH

#### Scenario: Reporting currency first
- **GIVEN** reporting currency UAH and a crypto asset with a price in UAH of last month and prices in USD of every day
- **WHEN** a member reads its series without `counter`
- **THEN** `counter` is UAH and `counters` are USD and UAH, in this order

#### Scenario: Long history
- **GIVEN** a daily price over three years
- **WHEN** a member reads the last 12 months, and then the series without `from`
- **THEN** the steps are `day` and then `week`, and a point of a week is its last price

#### Scenario: Price from the future
- **GIVEN** a manual price dated tomorrow
- **WHEN** a member reads the series
- **THEN** it is not among the points, while `counters` and `sources` name its asset and `Manual`

#### Scenario: Invalid parameters together
- **WHEN** a member reads the series with `counter` equal to `asset` and `to` before `from`
- **THEN** the response is `400` with `ValidationFailed` naming `counter` and `to`

#### Scenario: Prices of another wallet
- **GIVEN** wallet X has a manual price and an exchange of a global fund, and W has neither
- **WHEN** a member of W reads the fund's series
- **THEN** neither is in `points`, `opening` or `counters`

#### Scenario: Asset without prices
- **WHEN** a member reads the series of an asset that has never been priced
- **THEN** the response is `200` with a null `counter`, no `counters` and no points

### Requirement: Price chart on the asset page
The card «Ціни» of the asset page SHALL show the price over time as a line (`wallets-analytics`, **Charts**) between the filters and the table, per the
approved mockups (`design/asset-price-chart/`). It SHALL draw one pair: the counter-asset chosen in the filter, or with «Усі» the one **Price series** picks, from the prices of the chosen sources. The chart
SHALL name its pair, written in the direction whose latest price is at least 1, and keep that direction for the whole line.

The period is «30 днів», «6 місяців», «12 місяців» (at first) or «Увесь час», ending today: «30 днів» counts today, and the months are the current one and the 5 or 11 whole ones before it. It applies to the chart alone: the table keeps listing every price.
Above the line SHALL be the latest price of the period with its date, and its change as an amount and in percent with one decimal place since the opening price, or since the first
point when there is none, naming the date of the price it is compared with.

- A step without a price SHALL be drawn as a dashed level line at the last known price, up to the next price or the end of the period; before the first known price nothing is
  drawn. Prices of neighbouring steps are joined by a solid line.
- A manual price and a price from an exchange SHALL be marked on the line, each in its own shape, with a legend of those that are present.
- Hover, tap and the arrow keys SHALL go over the prices only, and show the date and time of the price, the price with the digits of the table, and its source.
- «Показати таблицею» lists the points with the same figures.

With fewer than two prices to draw, the opening one included, the card SHALL say so in place of the line and name the last known price; the choice of the period stays when the pair has more
prices outside it. Without any price of the asset there SHALL be no chart, only what the card says now. The chart SHALL load and fail on its own, with a retry, without
hiding the table, and SHALL follow every price added, changed or deleted in the card. On the administration page of a global asset the card has no chart.

When the pair has no price from the chosen sources, the card SHALL say that in place of the line.

#### Scenario: Market prices alone
- **GIVEN** a fund with daily market prices and exchanges above them
- **WHEN** a member turns «з обміну» off
- **THEN** the line, the latest price and the change are of market prices alone, and the table lists only them

#### Scenario: Year of a fund
- **GIVEN** a fund with a price of 100 UAH on 20 December 2025 and daily ones since 1 June 2026, the last 104.5 UAH today, 31 December 2026
- **WHEN** a member opens the fund's page
- **THEN** the chart is of 12 months, dashed at 100 ₴ until June, and says 104,50 ₴, +4,50 ₴ and +4,5 % since 20.12.2025

#### Scenario: Two currencies
- **GIVEN** reporting currency UAH and a crypto asset priced in USD and in UAH
- **WHEN** a member opens its page, and then chooses «USD»
- **THEN** the table first lists both and the chart names the price in ₴; then both show only prices in $

#### Scenario: Own purchase on the line
- **GIVEN** a fund with daily market prices and an exchange on 15 December
- **WHEN** a member marks 15 December
- **THEN** the point has the mark of an exchange, and its time, price and «з обміну» are shown and read out

#### Scenario: No price for weeks
- **GIVEN** the last price is of 1 December and today is 31 December
- **WHEN** a member chooses «30 днів»
- **THEN** in place of the line the card says that there are not enough prices in the period, and names the price of 1 December

#### Scenario: Price added
- **WHEN** a member adds a manual price for today
- **THEN** the table and the chart both show it without reloading the page

#### Scenario: Chart fails
- **WHEN** reading the series fails and the list is read
- **THEN** the table is shown, and in place of the chart the failure with «Спробувати ще раз»

#### Scenario: On a phone
- **WHEN** a member opens the page on a phone and taps the line
- **THEN** the chart fits the width, and the nearest price is shown above it

#### Scenario: Hryvnia page
- **GIVEN** the latest price of UAH in USD is 0.024
- **WHEN** a member chooses «USD» on the page of UAH
- **THEN** the chart shows 1 $ in ₴, as the table does
