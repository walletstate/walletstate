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
`GET /api/admin/prices?asset=<id>` lists them like **Read prices**, `POST /api/admin/prices`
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
3. **Pivot**: otherwise, if neither A nor B is the pivot currency P, convert A → P and P → B,
   each by step 2 at T.
4. **No path**: otherwise the amount is **unconverted**. It is reported with its asset, and
   never as zero or as an error.

Full precision is kept throughout; rounding is display only. The pivot is the active global
asset with identifier `iso4217` equal to `PRICES_PIVOT` (default `USD`); with no such asset,
step 3 is skipped. `wallets.api` SHALL publish conversion of many amounts at one instant.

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
- **GIVEN** pivot USD, market prices BTC → USD 91 000 and USD → UAH 41.5, and no price between BTC and UAH
- **WHEN** 0.1 BTC is converted to UAH at T
- **THEN** the result is 377 650 UAH

#### Scenario: No path
- **GIVEN** a custom asset with no price at or before T
- **WHEN** it is converted to UAH at T
- **THEN** the amount comes back unconverted, in its own asset

### Requirement: Valuation
`GET /api/valuation?at=<instant>&in=<assetId>` (wallet route; `at` defaults to now, `in` to the
wallet's reporting currency) SHALL take the balances at `at` of the current wallet's `Asset` and
`Liability` accounts and convert each by **Conversion** into `in`. It SHALL return
`{ asset, at, total, unconverted, accounts }`:
- `accounts` holds `{ account, total, unconverted }` per account that has a balance;
- `total` is the sum of the converted amounts;
- `unconverted` lists `{ asset, amount }` summed per asset.

With no `in` and no reporting currency the response is `ValuationAssetRequired` (409). An `in`
the wallet cannot see is `AssetNotFound` (404).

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
