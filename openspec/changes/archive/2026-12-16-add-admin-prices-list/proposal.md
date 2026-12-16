## Why

Administrators see market prices only one global asset at a time, on its admin page. To check
what the price jobs loaded, or to find a wrong rate, they need every market price in one table,
narrowed by date and by the assets on each side of the pair.

## What Changes

- `GET /api/admin/prices` no longer requires `asset`: without filters it lists every market
  price, newest first. New optional parameters: `base` and `quote` (repeated asset ids, the
  "from" and "to" sides of the pair) and `from` / `to` (instants, the half-open range `[from, to)`; the page turns its dates into it). `asset` and
  `counter` keep their meaning, so the admin asset page works as before.
- A new admin page «Ринкові ціни» (`/admin/prices`, an item of the admin side bar) with the
  table of market prices (date, base → quote, value), filters «Дата з», «Дата по», «З активів» and
  «В активи», «Показати ще», and adding, editing and deleting a price with the existing price
  dialog. Loading, empty, no-results and error states; wide and phone layouts.
- A mockup in `design/admin-prices/`.

No new data or tables; one migration adds an index for listing market prices by time.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `wallets-prices`: «Market prices» — the admin list takes optional `asset`, repeated `base` and
  `quote`, and a `from` / `to` date range; new requirement «Market prices admin list page».

## Impact

- **Module:** `wallets`, area `prices` (`MarketPrices.list`, `PricesQueries`, `PriceQuery`,
  `PriceBodyValidation`); `admin` (`AdminPricesEndpoints`, unchanged routes apart from the new
  filter). No other module's `api` is used.
- **Isolation:** market prices are global reference data (§III): rows of `prices` with no
  wallet, read in a system transaction and only by users with the `Admin` role. No wallet data is
  read; the wallet route `GET /api/prices` does not change.
- **Contract:** `listMarketPrices` gets new query parameters, and `asset` becomes optional
  there; the web client is regenerated. `GET /api/prices` keeps `asset` required (its own query
  type).
- **Web:** `features/admin` (new page, route, side-bar link), Ukrainian translations, unit and
  e2e tests.
