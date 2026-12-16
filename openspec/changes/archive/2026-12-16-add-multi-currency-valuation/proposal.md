## Why

Members want to value the wallet in UAH, USD or EUR, and today much of it cannot be converted
into USD or EUR. Market prices arrive in two hubs: the NBU rates and Inzhur
NAVs are in UAH, CoinGecko prices in USD, bond accruals in their face asset. The conversion takes
one hop through a single pivot (`PRICES_PIVOT`, USD), and only when neither side is the pivot, so
EUR → USD, a fund or a UAH bond → USD, BTC → EUR and a custom asset priced manually in UAH → USD
all come back unconverted. A job that writes cross rates as market prices would not help with
manual and derived prices (they belong to one wallet), would depend on the order and reruns of
the other jobs, and would store made-up prices as `Market`.

## What Changes

- **Several pivots.** `PRICES_PIVOTS` (ordered `iso4217` codes, default `USD,UAH`; replaces
  `PRICES_PIVOT`) is a setting of the deployment, matching the sources it loads. After the pair
  step, the conversion tries a path through one pivot (A → P → B) and then through two
  (A → P1 → P2 → B), each leg by the at-or-before pair rule, the first path in pivot order wins;
  nothing is stored, so history and every source (market, manual, derived) work at once.
- The wallet keeps one reporting currency (`displayAsset`); with the new rule any of UAH, USD or
  EUR can be chosen and the valuation (`GET /api/valuation`, also with `in`) and «Рахунки» value
  everything in it. Showing several currencies at once comes later with analytics and dashboard
  widgets (`add-analytics-trends`, `add-analytics-dashboards`).

**UI (design + web):** none; the existing reporting currency, valuation and net worth show what
used to come back unconverted.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-prices`: conversion through several pivots; valuation in any currency they reach

## Impact

- **Module:** `wallets`, area `prices` (`Conversion`, `ConversionService`, `PivotAssets`,
  `PricesConfig`); no migration, no contract change
- **Isolation:** unchanged — prices are read in the wallet's transaction under RLS (its manual
  prices and the global market prices); derived prices come from its own entries
- **Config:** `PRICES_PIVOTS` replaces `PRICES_PIVOT` in `application.conf`; the old variable is
  removed and no longer read
- **Docs:** `domain-model.md` (conversion rule)
- **Analytics:** `add-analytics-trends` converts with the same rule

