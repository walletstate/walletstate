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
`GET /api/prices?asset=<id>&counter=<id>&cursor=<cursor>&limit=<n>` (wallet route) SHALL
return, newest first (by `at`, then source — manual, derived, market — and id), the prices visible to the current wallet in
which `asset` is the base or the quote: its manual prices, its derived prices and market
prices. `counter` restricts it to prices whose other asset is `counter`. The response is a page
(`limit` 1–100, default 50) with a cursor for the next page. An asset the wallet cannot see is
`AssetNotFound` (404).

#### Scenario: All sources on one page
- **GIVEN** USD has a market price BTC → USD, a manual price Квартира → USD and a derived price UAH → USD in W
- **WHEN** a member of W reads USD's prices
- **THEN** all three are returned newest first, each with its source; another wallet's manual and derived prices are not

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
more on demand and offering a filter by counter-asset. A price SHALL be shown in the direction
whose value is at least 1 (`1 $ = 41,52 ₴`, `1 BTC = 91 000 $`); on a phone the table becomes a
list. Members SHALL add, edit and delete manual
prices there in a dialog with the counter-asset, the direction, the date and time, and the
value. Field errors and `PriceTaken` SHALL appear on their fields. Market and derived prices are
read-only. A custom asset with no price SHALL show a hint that it has no value until it is
priced.

#### Scenario: Member adds a manual price
- **WHEN** a member adds a price for «Квартира» in UAH on the asset page
- **THEN** it appears at the top of the table with the source «ручна»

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
