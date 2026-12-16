## MODIFIED Requirements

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

## ADDED Requirements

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
