# wallets-assets Specification

## Purpose

The asset catalogue of the `wallets` module: global assets shared by every wallet and managed by system administrators, custom assets of one wallet managed by its members, browsing with filters and keyset pagination, Row-Level Security on the `assets` table, and the catalogue dialog and asset page of the web app's «Активи» destination and the «Глобальні активи» admin page.

## Requirements

### Requirement: Asset fields and validation
An `Asset` ([domain-model.md](../../project/architecture/domain-model.md#asset))
SHALL have `id`, `scope` (`Global` | `Wallet`), `type` (`Fiat`, `Crypto`, `Bond`,
`Stock`, `Fund`, `Commodity`, `RealEstate`, `Other`), `ticker`, `name`, optional
`symbol`, `scale` and `icon`, `identifiers` (a key→value map) and `isActive`. The API SHALL NOT
expose which wallet owns a custom asset: a custom asset is only ever visible in its own
wallet. Create and update bodies SHALL be validated field by field, reporting every
invalid field at once:

| Field | Rule |
| --- | --- |
| `type` | one of the types above |
| `ticker` | 1–20 characters after trimming, no whitespace inside; case kept (`wstETH`); not unique |
| `name` | 1–64 characters after trimming |
| `symbol` | absent or 1–8 characters after trimming |
| `scale` | absent or an integer 0–18 |
| `icon` | absent or 64 lowercase hex characters; an icon visible where the asset lives: the current wallet's or a global icon for a custom asset, a global icon for a global asset |
| `identifiers` | in requests an ordered list of `{ key, value }`, at most 10; keys 1–32 characters of `a–z`, `0–9`, `_`, `-`, `.`, each key at most once; values 1–128 characters after trimming; responses return them as a key→value map |

Well-known identifier keys are `iso4217`, `isin`, `network` and `contract`; other keys are
allowed.

Declared errors of create and update: `ValidationFailed` (Invalid, 400) naming
`type`, `ticker`, `name`, `symbol`, `scale`, `icon`, `identifiers` or `identifiers[].key` /
`identifiers[].value`; `IconNotFound` (NotFound, 404; see `icons-library`) for a well-formed
icon that is not visible where the asset lives.

#### Scenario: Every invalid field is reported
- **WHEN** a member creates an asset with a blank ticker, a 65-character name and scale 19
- **THEN** the response is `400` with `ValidationFailed` naming `ticker`, `name` and `scale`, and nothing is created

#### Scenario: Ticker case is kept
- **WHEN** a member creates an asset with ticker `wstETH`
- **THEN** the asset's ticker is `wstETH`

#### Scenario: Invalid identifier key
- **WHEN** a member creates an asset with the identifier key `ISIN code`
- **THEN** the response is `400` with `ValidationFailed` naming `identifiers[].key`

#### Scenario: Errors name the identifier in the order sent
- **WHEN** a member sends six identifiers and the fifth has a blank value and the sixth repeats the first key
- **THEN** the response is `400` with `ValidationFailed` naming `identifiers[4].value` and `identifiers[5].key`

#### Scenario: Asset icon must be visible where the asset lives
- **WHEN** an admin creates a global asset with a wallet's icon, and a member of W creates a custom asset with an icon of wallet X
- **THEN** both responses are `404` with `IconNotFound` and nothing is created

#### Scenario: Custom asset with a global icon
- **WHEN** a member creates a custom asset with a global icon
- **THEN** the asset is created with that icon

### Requirement: Browse the catalogue
`GET /api/assets` (wallet route) SHALL return the global assets together with the
current wallet's custom assets, ordered by ticker (case-insensitive) then id, with
two-way keyset pagination: `limit` (default 50, at most 200) and `cursor` (an opaque
token taken from a previous page's `next` or `prev`); the response is
`{ items, next, prev }`, where `next` is null on the last page and `prev` null on the
first. Optional filters: `q` (case-insensitive substring of ticker or name, or an
exact identifier value), `type` (repeatable), `scope` (`Global` | `Wallet`) and
`includeRetired` (default false). `GET /api/assets/{assetId}` (wallet route) SHALL
return one asset visible in the current wallet, retired or not.

Authorization: any member of the current wallet. Custom assets of other wallets SHALL
NOT appear in lists, and reading one SHALL answer as if it did not exist; the database
SHALL hide them as well (see the isolation requirement).

Declared errors: `AssetNotFound` (NotFound, 404) for get; `ValidationFailed`
(Invalid, 400) for a `limit` outside 1–200 or a malformed `cursor`.

#### Scenario: Global and own custom assets are listed together
- **WHEN** global assets USD and BTC exist, wallet W has the custom asset «Квартира» and wallet X has the custom asset «Дача», and a member of W lists the catalogue
- **THEN** the items are BTC, USD and «Квартира» ordered by ticker, without «Дача»

#### Scenario: Retired assets are hidden by default
- **WHEN** the global asset UAH is retired and a member lists the catalogue without and with `includeRetired=true`
- **THEN** UAH is missing from the first list and present, marked inactive, in the second

#### Scenario: Search, type and scope filters
- **WHEN** a member lists with `q=us`, `type=Fiat`, `scope=Global`
- **THEN** only global fiat assets whose ticker or name contains «us» in any case are returned

#### Scenario: Search by identifier
- **WHEN** a global asset has the identifier `isin: UA4000227045` and a member searches `q=UA4000227045`
- **THEN** that asset is returned

#### Scenario: Pages follow each other without gaps
- **WHEN** 120 assets are visible and a member pages with `limit=50`
- **THEN** three pages return 50, 50 and 20 distinct assets in order; the first page's `prev` and the last page's `next` are null

#### Scenario: Paging back returns the same pages
- **WHEN** a member on the third of those pages follows `prev` twice
- **THEN** they get the second page and then the first, with the same items in the same order, and the first page's `prev` is null

#### Scenario: Another wallet's custom asset is not found
- **WHEN** a member of W gets a custom asset of wallet X
- **THEN** the response is `404` with `AssetNotFound`

#### Scenario: Browsing needs a wallet
- **WHEN** a signed-in user without a current wallet lists the catalogue
- **THEN** the response is `401` with `WalletContextRequired`

### Requirement: Manage custom assets
`POST /api/assets` (wallet route) SHALL create a custom asset in the current wallet
(`scope: Wallet`, `isActive: true`) from `{ type, ticker, name, symbol?, scale?,
identifiers }`, enable it in that wallet in the same transaction (a new wallet asset placed
last at the top level, see `wallets-wallet-assets`) and return it with `201`. `PUT /api/assets/{assetId}` (wallet route)
SHALL replace `type`, `ticker`, `name`, `symbol`, `scale`, `identifiers` and `isActive`
of a custom asset of the current wallet and return the updated asset with `200`;
setting `isActive` to false retires the asset and to true reactivates it. There SHALL
be no delete: assets stay readable for history. Identifiers of custom assets need not
be unique.

Authorization: any member of the current wallet; the asset belongs to that wallet only.
Global assets cannot be changed through these endpoints.

Declared errors: `ValidationFailed` (Invalid, 400); `IconNotFound` (NotFound, 404) for an icon
not visible to the wallet; for create also
`WalletAssetLimitReached` (Conflict, 409) when the wallet already has 500 wallet assets;
for update also `AssetNotFound`
(NotFound, 404) for an unknown id or another wallet's custom asset, and
`GlobalAssetReadOnly` (Forbidden, 403) for a global asset.

#### Scenario: Member creates a custom asset
- **WHEN** a member of W creates `{ type: RealEstate, ticker: "FLAT-KYIV", name: "Квартира на Подолі", scale: 0 }`
- **THEN** the response is `201` with a `Wallet`-scoped active asset with those fields and empty identifiers, visible in W's catalogue and enabled in W as the last top-level wallet asset

#### Scenario: Member edits and retires a custom asset
- **WHEN** a member of W renames the custom asset «Квартира» and sets `isActive` to false
- **THEN** the response is `200` with the new name and `isActive: false`, and the asset disappears from the default catalogue list

#### Scenario: Retiring a custom asset keeps it enabled
- **WHEN** a member retires the custom asset «Квартира», which is enabled in W
- **THEN** W's wallet asset «Квартира» stays active and its asset is listed with `isActive` false

#### Scenario: Retired custom asset is reactivated
- **WHEN** a member sets `isActive` back to true on a retired custom asset
- **THEN** the asset is active and listed again

#### Scenario: Global asset cannot be edited as a member
- **WHEN** a member of W updates the global asset USD through `PUT /api/assets/{id}`
- **THEN** the response is `403` with `GlobalAssetReadOnly` and nothing changes

#### Scenario: Another wallet's custom asset cannot be edited
- **WHEN** a member of W updates a custom asset of wallet X
- **THEN** the response is `404` with `AssetNotFound` and nothing changes

### Requirement: Asset isolation in the database
The `assets` table SHALL have Row-Level Security enabled and forced. A transaction in a
wallet SHALL see global rows (null `wallet_id`) and its own wallet's rows, and SHALL
write only its own wallet's rows. A transaction with no wallet SHALL see and write only
global rows. Global rows SHALL be written only by the admin endpoints, which check the
system administrator role in the server. Assets SHALL have no hard delete: no endpoint
deletes them.

#### Scenario: Rows cannot be deleted
- **WHEN** a transaction in wallet W deletes a global row or one of X's rows
- **THEN** no row is deleted

#### Scenario: Other wallets' custom assets are invisible to SQL
- **WHEN** a transaction in wallet W selects all rows of `assets` while X has custom assets
- **THEN** it gets the global rows and W's rows only

#### Scenario: A wallet transaction cannot write global rows
- **WHEN** a transaction in wallet W inserts a row with null `wallet_id`, or updates or deletes a global row
- **THEN** the database refuses the insert and changes no global rows

#### Scenario: A wallet transaction cannot write another wallet's rows
- **WHEN** a transaction in wallet W inserts a row with X's `wallet_id`, or updates or deletes X's rows
- **THEN** the database refuses the insert and changes no rows of X

#### Scenario: A transaction without a wallet writes only global rows
- **WHEN** a transaction with no wallet inserts a global row and a row with W's `wallet_id`
- **THEN** the global row is stored and the wallet row is refused

### Requirement: Assets screen
The web app SHALL show the active global assets (see the mockup snapshots in
`design/assets/` and `design/wallet-assets/`) in the «Додати з каталогу» dialog of the
wallet assets screen (the «Активи» destination, `wallets-wallet-assets`): the asset's icon (or
its ticker chip without one), ticker, name, type and «Увімкнено» or «Увімкнути» per row; a search field; type filter chips; «Показати ще» loads
the next page. Custom assets are not listed there: they are created already enabled. The dialog only enables assets;
«Відкрити в каталозі» on the wallet assets screen opens an asset's detail page (all fields, identifiers, and
the wallet's settings when it is enabled); back returns to where it was opened. The custom
asset dialog creates («Створити свій актив») and edits custom assets, including «Іконка», which
opens the icon picker with the purpose `Assets` (`IconNotFound` is shown under it). The catalogue dialog
and the detail page SHALL have loading, empty («Глобальних активів ще немає»), no-results and error
states and work on wide and phone layouts.

#### Scenario: Member browses and searches
- **WHEN** a member opens «Додати з каталогу» and types «hryv» in search
- **THEN** the dialog shows the matching global assets with their icons and whether each is enabled, and no custom assets

#### Scenario: Member creates a custom asset
- **WHEN** a member presses «Створити свій актив», fills type, ticker and name and saves
- **THEN** the dialog closes, a toast confirms it, and the asset appears on the wallet assets screen marked «Свій»

#### Scenario: Field errors are shown on the fields
- **WHEN** a member saves the asset dialog with a blank name and scale 19
- **THEN** the dialog stays open with the messages under «Назва» and «Точність»

#### Scenario: Member edits, retires and reactivates a custom asset
- **WHEN** a member opens a custom asset's detail page, edits it and presses «Архівувати», then presses «Відновити»
- **THEN** the asset is marked «В архіві» on the detail page and on the wallet assets screen, and is active after restoring

#### Scenario: Global assets are read-only in the catalogue
- **WHEN** any user, admin included, opens a global asset's detail page
- **THEN** the catalogue fields have no edit, archive or restore actions; an admin sees a link «Керувати в адмініструванні» to the asset on the admin page

#### Scenario: Empty catalogue
- **WHEN** a member opens «Додати з каталогу» while no global asset is active
- **THEN** the empty state «Глобальних активів ще немає» is shown with «Створити свій актив»

### Requirement: Global assets admin page
The web app SHALL have an admin page «Адміністрування → Глобальні активи» (route
`/admin/assets`, see `design/assets/`), reachable from the user menu item
«Адміністрування», which is shown only to users whose session role is `Admin`. The page
SHALL list global assets (icon, ticker, name, type, active / archived), with search, type
filter chips and a «Показати архівні» switch (on by default), «Показати ще» for the
next page; create a global asset; edit one, including «Іконка» (the icon picker with the
purpose `Assets`, global icons only); archive and restore it. It SHALL work
without a current wallet and have loading, empty («Глобальних активів ще немає»),
no-results and error states, on wide and phone layouts. A non-admin opening the route
SHALL be sent to the home page.

#### Scenario: Admin opens the admin page
- **WHEN** an admin opens the user menu and chooses «Адміністрування»
- **THEN** the global assets page lists every global asset, archived ones marked

#### Scenario: Admin creates a global asset
- **WHEN** an admin presses «Додати глобальний актив», fills type «Фіатна валюта», ticker «UAH», name, symbol «₴», scale 2 and the identifier `iso4217` = `UAH`, and saves
- **THEN** the dialog closes, a toast confirms it, and UAH appears on the admin page and in every wallet's catalogue marked «Глобальний»

#### Scenario: Taken identifier is shown on the field
- **WHEN** an admin saves a global asset whose identifier is taken
- **THEN** the dialog stays open with «Цей ідентифікатор уже має інший глобальний актив» on that identifier row

#### Scenario: Admin archives and restores a global asset
- **WHEN** an admin presses «Архівувати» on a global asset and later «Відновити»
- **THEN** the asset is marked archived and hidden from wallets' default catalogue, then active again

#### Scenario: Non-admins do not see administration
- **WHEN** a user with the `User` role opens the user menu, or navigates to `/admin/assets` directly
- **THEN** there is no «Адміністрування» item, and the direct route lands on the home page

#### Scenario: Seeded currencies on the admin page
- **WHEN** an admin opens the page on a fresh deployment
- **THEN** the seeded fiat currencies are listed with their icons, all active, and each can be archived

#### Scenario: Admin changes a currency's icon
- **WHEN** an admin edits the seeded UAH, picks another global icon in «Іконка» and saves
- **THEN** UAH shows the new icon on the admin page and in wallets that have not set their own

#### Scenario: Empty global catalogue
- **WHEN** an admin opens the page while there are no global assets
- **THEN** the empty state «Глобальних активів ще немає» is shown with «Додати глобальний актив»

### Requirement: Seeded fiat currencies
Every deployment SHALL have the fiat currencies of ISO 4217 in circulation (list one without
funds, precious metals, SDR and test codes) as active global assets, seeded once by a
migration. Each SHALL have `type: Fiat`, ticker = the alphabetic code, name = the English ISO
name, scale = the ISO minor unit, a symbol where CLDR has a distinct one, the identifier
`iso4217` = the code, and as `icon` its seeded currency icon (see `icons-library`). Admins
manage them like any other global asset and may retire the ones a deployment does not use.

#### Scenario: Fresh deployment has the fiat currencies
- **WHEN** a member of a new wallet on a fresh deployment lists the catalogue with `type=Fiat` and `limit=200`
- **THEN** the list has the 155 ISO 4217 fiat currencies, all active and each with an icon, among them UAH with name «Hryvnia», symbol «₴», scale 2 and `iso4217: UAH`, and JPY with scale 0

#### Scenario: A seeded currency can be enabled
- **WHEN** a member of a new wallet enables the seeded UAH
- **THEN** UAH is an active wallet asset of that wallet

#### Scenario: Admin retires a seeded currency
- **WHEN** an admin sets `isActive` to false on the seeded ZWG
- **THEN** ZWG is hidden from every wallet's default catalogue list and still readable by id

#### Scenario: Seeded identifiers are taken
- **WHEN** an admin creates a global asset with `iso4217: UAH` on a fresh deployment
- **THEN** the response is `409` with `AssetIdentifierTaken` naming `iso4217` and `UAH`

### Requirement: Global assets administration
`GET /api/admin/assets` (admin route) SHALL list global assets only, with the same
ordering, pagination and `q` / `type` filters as the catalogue and `includeRetired`
defaulting to true, without needing a wallet.
`POST /api/admin/assets` (admin route) SHALL create a global asset (`scope: Global`,
`isActive: true`) from the same body as a custom asset and return it with `201`.
`PUT /api/admin/assets/{assetId}` (admin route) SHALL replace the same fields of a
global asset, including `isActive`, and return it with `200`, except `type`: a global asset's
type is fixed when it is created, and a body with another type SHALL be refused with
`AssetTypeLocked` (Conflict, 409) and change nothing. An identifier — a
`(key, value)` pair — SHALL belong to at most one global asset, retired ones included,
so that prices and imports resolve an external identity to one asset. A fresh deployment
SHALL start with the seeded fiat currencies and cryptocurrencies as its only global assets.

Authorization: only users with the `Admin` role (see `users-authentication`), checked on
every request; no wallet is needed. Other users get `403` with `AdminRequired` from the
auth middleware.

Declared errors: `ValidationFailed` (Invalid, 400); `AssetIdentifierTaken`
(Conflict, 409) with the key and value; `IconNotFound` (NotFound, 404) for an icon that is not
a global icon; for update also `AssetNotFound` (NotFound, 404) for an unknown id and for any
custom asset, and `AssetTypeLocked` (Conflict, 409) for a changed type.

#### Scenario: Admin lists global assets without a wallet
- **WHEN** an admin without a current wallet lists `GET /api/admin/assets` while UAH is retired and wallet W has custom assets
- **THEN** the list has every global asset including UAH and none of W's custom assets

#### Scenario: Admin creates a global asset
- **WHEN** an admin creates `{ type: Fiat, ticker: "UAH", name: "Українська гривня", symbol: "₴", scale: 2, identifiers: [{ key: "iso4217", value: "UAH" }] }`
- **THEN** the response is `201` with a `Global`-scoped active asset, visible in every wallet's catalogue

#### Scenario: Identifier is unique among global assets
- **WHEN** a global asset has `iso4217: UAH` and an admin creates or updates another global asset with `iso4217: UAH`
- **THEN** the response is `409` with `AssetIdentifierTaken` naming `iso4217` and `UAH`, and nothing changes

#### Scenario: Custom assets may repeat an identifier
- **WHEN** a global asset has `iso4217: UAH` and a member creates a custom asset with `iso4217: UAH`
- **THEN** the custom asset is created

#### Scenario: Admin retires a global asset
- **WHEN** an admin sets `isActive` to false on the global asset UAH
- **THEN** UAH is hidden from every wallet's default catalogue list and still readable by id

#### Scenario: Global asset keeps its type
- **GIVEN** the global fund «iShares Core MSCI World» is held in wallet W
- **WHEN** an admin updates it with type `Crypto`
- **THEN** the response is `409` with `AssetTypeLocked` and nothing changes, and renaming it while keeping `Fund` succeeds

#### Scenario: Unused global asset keeps its type too
- **GIVEN** a global `Fiat` asset that no wallet uses
- **WHEN** an admin updates it with type `Stock`
- **THEN** the response is `409` with `AssetTypeLocked`

#### Scenario: Admin endpoints cannot touch custom assets
- **WHEN** an admin updates a custom asset through `PUT /api/admin/assets/{id}`
- **THEN** the response is `404` with `AssetNotFound` and nothing changes

#### Scenario: Non-admin is refused
- **WHEN** a signed-in user with the `User` role calls `POST /api/admin/assets`
- **THEN** the response is `403` with `AdminRequired` and nothing is created

#### Scenario: Revoked role takes effect immediately
- **WHEN** an admin's role is set back to `User` in the database while their token is still valid, and they call an admin endpoint
- **THEN** the response is `403` with `AdminRequired`

#### Scenario: Fresh deployment has only the seeded currencies
- **WHEN** a member of a new wallet on a fresh deployment lists the catalogue with `scope=Global` and `includeRetired=true`
- **THEN** every listed asset is a seeded fiat currency or a seeded cryptocurrency, 255 in all

### Requirement: Seeded cryptocurrencies
Every deployment SHALL have, seeded once by a migration, the 100 largest cryptocurrencies by
market capitalisation in the CoinGecko ranking of 2026-11-28 as active global assets, leaving out
tokenised real-world assets (funds, treasuries, credit) and the sanctioned rouble stablecoin
A7A5; tokenised gold stays. Each SHALL have `type: Crypto`, ticker = the coin's symbol
(Latin letters upper-cased), name = its CoinGecko name, scale = its real decimals (on its own
chain, or a token's on its home chain) capped at 18, the symbol `₿` for Bitcoin and none for the
others, no identifiers (their CoinGecko ids live in the `CoinGecko` price job's mapping, see
`marketdata-price-integrations`), and as `icon` its seeded cryptocurrency
icon (see `icons-library`). The seeded ids SHALL be 1001–1100 in ranking order (Bitcoin = 1001);
ids 1000–9999 are kept for seeded cryptocurrencies. The common cryptocurrencies listed below SHALL
be among them (MATIC as its successor POL). Admins manage them like any other global
asset and may retire the ones a deployment does not use.

#### Scenario: Fresh deployment has the cryptocurrencies
- **WHEN** a member of a new wallet on a fresh deployment lists the catalogue with `type=Crypto` and `limit=200`
- **THEN** the list has the 100 seeded cryptocurrencies, all active and each with an icon and no `coingecko` identifier, among them BTC (id 1001, «Bitcoin», `₿`, scale 8), ETH (scale 18), USDT (scale 6) and SOL (scale 9)

#### Scenario: Common cryptocurrencies are seeded
- **WHEN** a member lists the catalogue with `type=Crypto` and `limit=200` on a fresh deployment
- **THEN** BTC, ETH, USDT, USDC, BNB, XRP, SOL, TRX, ADA, DOT, NEAR, LTC, ATOM, KAS, PEPE and POL are among them

#### Scenario: Excluded tokens are not seeded
- **WHEN** a member searches the catalogue for `BUIDL`, `USTB` and `A7A5` on a fresh deployment
- **THEN** none of them is found, while `XAUT` is found as a `Crypto` asset

#### Scenario: Seeded coingecko ids are taken
- **WHEN** an admin maps another asset to `bitcoin` in the `CoinGecko` price job on a fresh deployment
- **THEN** the response is `409` with `PriceJobAssetTaken` naming `key`, because the job's mapping has the 100 seeded cryptocurrencies, BTC with the key `bitcoin`

#### Scenario: Member enables a seeded cryptocurrency in the web app
- **WHEN** a member opens «Додати з каталогу», chooses the type «Криптовалюта», types «btc» and presses «Увімкнути» on Bitcoin
- **THEN** the row shows the Bitcoin badge and «Увімкнено», and BTC appears in «Активи» with that badge
