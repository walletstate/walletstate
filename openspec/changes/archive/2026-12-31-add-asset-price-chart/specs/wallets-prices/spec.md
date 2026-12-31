## ADDED Requirements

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

## MODIFIED Requirements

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
