## Context

**Conversion** takes the latest price of a pair among market, manual and derived ones. `convert` (one instant) and `convertDays` (many days) load them
separately by owner and apply one pure rule, `Conversion.convertBy`, whose legs are looked up by a function. Every point of the net worth is already valued at
its own prices, so price changes are counted; what is missing is the choice of the source.

Gate 1 (specs, design, tasks; own prices as a named fallback; the choice also in the card «Чиста вартість») approved by the owner on 2026-12-23.
Gate 2 (the pages in `design/net-worth-price-source/`, with the mark «є власні ціни» on a marked point) approved by the owner on 2026-12-23.

## Goals / Non-Goals

**Goals:** a net worth that follows market prices; nothing drops out of the total silently; a figure and a line with the same setting agree.

**Non-Goals:** the choice on «Рахунки», in «Баланси» or for income and expenses; a wallet-wide setting; loading prices.

## Decisions

**1. The rule is about a pair, not about the asset held.** With `Market`, a price between two global assets counts only when it is a market one. A
price with a custom asset on either side always counts: custom assets have no market prices. So «Квартира» → USD may be manual while USD → UAH
is the market rate. Applying it to the held asset alone would let an own currency exchange move everything held in dollars.

**2. The fallback is for the whole conversion, not per leg.** First the usual path (pair, one pivot, two pivots) over the allowed prices; only when
none exists, **Conversion** over all prices. Falling back leg by leg would take an old own BTC → UAH exchange before looking at BTC → USD → UAH at
market prices.

**3. A fallback is counted and named.** The answer lists such assets in `ownPriced`, and the screens say «За власними цінами: …». Alternative: list them as
«не враховано». It is stricter, but a bond without market prices would vanish from the total, and the line would jump when its first market
price appears by the whole holding instead of by the difference in price.

**4. Old market prices win over fresh own ones.** With `Market` the latest market price counts however old it is. An age limit would be a second hidden
rule; the choice «Усі ціни» is there for this case.

**5. The valuation and its card get the choice too.** Otherwise a line by market prices and the figure beside it differ with nothing to align them.
The two cards keep their own settings; nothing links them. «Рахунки» and «Баланси» stay with all prices.
Alternative: a setting of the wallet for every value. One rule everywhere, but it would also change «Рахунки», sums in one currency and stored cards, and the two
sources could not be compared side by side.

**6. The setting is optional and absent by default.** `prices` is `All` or `Market` in a card, `all` or `market` in a query; none means all. Nothing stored
changes, so no migration.

**7. «Ринкові ціни», not «глобальні».** The glossary and the asset page already call this source «ринкова».

## Contract

| Operation | New | Errors |
| --- | --- | --- |
| `GET /api/valuation` | `prices=all\|market`; `ownPriced: [assetId]` in the answer and in each account | as before; `ValidationFailed` for another value |
| `GET /api/analytics/net-worth` | the same parameter; `ownPriced: [assetId]` in each point and in `opening` | the same |
| dashboards | `prices` in `NetWorth` and `NetWorthTrend` | `ValidationFailed` naming `cards[i].content.prices` |

`ownPriced` is always sent, ordered by id, and empty with all prices.

## Backend

- `Prices.convert` and `convertDays` take a `PriceScope` (`All`, `Market`); `ConvertedAmount` says whether it fell back.
- The queries already return the market and the own price of a pair separately, so none changes. With `Market` one more small query tells which of the
  assets in the needed pairs are global; the quotes are then split in memory into the allowed ones and all.
- Valuation and series collect `ownPriced` from the converted amounts; a balance of zero is not listed.
- Dashboards: an optional enum in two card types; decoding of stored JSON is unchanged.

## UI design

Pages in `design/net-worth-price-source/mockup/`, starting from `design/analytics-trends/` and `design/dashboard-chart-cards/`: `networth-1600` (the select and the line «За
власними цінами»), `networth-phone-dark`, `editor-trend-1600`, `editor-figure-phone`, `home-1600` (both cards with market prices), `states-1280` (own prices together with «не
враховано», nothing valued by own prices).

- «Ціни» is a select «Усі ціни / Ринкові ціни» beside the currency; in the editors a hint says what the choice leaves out.
- «За власними цінами» is a quiet line of its own next to «Не враховано» and names the assets of the marked point, the last one at first.
- A card by market prices says «за ринковими цінами» in its head, so two cards with different settings can be told apart. A marked point with own prices has the mark «є власні ціни», as «не все враховано» does.

## Risks / Trade-offs

- [Choosing market prices changes nothing for an asset that has none] → the line «За власними цінами» names it.
- [A jump on the day of the first market price] → the marked point before it names the asset; it is a jump by the difference in price only.
- [Twice the conversion work] → the second path runs only where the first finds nothing; measured on the data of `add-analytics-trends`
  (50 000 postings, 20 assets) against its target of 500 ms.
  Measured on 2026-12-23: 50 000 postings over ten years, 20 assets, 69 350 daily prices, over the routes against Postgres in a container, the
  first run and the median of five more. Net worth over ten years (by quarters) by market prices 213 and 196 ms, by all prices 159 and 177 ms;
  with five of the assets priced only by the wallet's own prices, so that each falls back, 187 and 187 against 175 and 169 ms. A year by days
  about 90 ms, the valuation about 30–40 ms. Not measured: several pivots with many assets without a price.
- [Rollback to an older version] → it ignores the setting and shows all prices; saving a dashboard there drops the setting. Tested by decoding a card with an
  unknown field.

## Migration Plan

None: no schema change.
