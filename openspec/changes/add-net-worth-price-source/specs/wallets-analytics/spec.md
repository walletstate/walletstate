## MODIFIED Requirements

### Requirement: Net worth over time
`GET /api/analytics/net-worth` (wallet route) SHALL take `period` or `from` and `to` with the rules of the
ledger filter, `account` and `folder` (repeated, at most 50 each), `step`, `in` (the reporting currency by
default) and `prices` (`all` by default, or `market`), and return `{ asset, step, period, opening, points }`. A point is
`{ from, to, complete, total, unconverted, ownPriced }`: the balances of the covered accounts at the end of its last
day, for today at the time of the request, converted at that instant; `unconverted` lists `{ asset, amount }`.
With `prices=market` the conversion is **Conversion by market prices** (`wallets-prices`), and `ownPriced` lists the ids of the assets of the point that fell back to all
prices; with `all` it is empty.
`opening` is the same at the end of the day before the period, or null when the period has an open start or there are no points.
`period` is the dates used, or null without points.

The covered accounts are the `Asset` and `Liability` accounts, retired ones included, among the chosen ones and those in the chosen
folders with their sub-folders, as they are now; with nothing chosen, all of them. An id that is not such an
account or folder of the wallet adds nothing, and when none is, nothing is covered: it SHALL
never widen to the whole wallet.

The series SHALL end today at the latest; an open start becomes the first day with a posting on a covered account. A period
that starts after today gives no points, and so do covered accounts without any posting up to now.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400),
`SeriesTooLong` (Invalid, 400), `AssetNotFound` (NotFound, 404), `ValuationAssetRequired` (Conflict, 409).

#### Scenario: Value changes with the rate
- **GIVEN** an account with 1 000 USD since 1 September and 1 USD worth 41 UAH at the end of September and 42 UAH at the end of October
- **WHEN** a member reads `from=2026-09-01&to=2026-10-31&step=month&in=<UAH>`
- **THEN** `opening` is 0 and the points are 41 000 and 42 000

#### Scenario: The last point is the valuation
- **WHEN** a member reads the net worth of `period=this-month` and `GET /api/valuation` at the same time, both with the same `prices`
- **THEN** the last point's `total`, `unconverted` and `ownPriced` equal those of the valuation

#### Scenario: Transfer between own accounts
- **GIVEN** 5 000 UAH are moved from Mono Black to «Готівка»
- **WHEN** a member reads the net worth of both, and then of Mono Black alone
- **THEN** the first does not change and the second falls by 5 000 UAH

#### Scenario: Not priced yet
- **GIVEN** «Квартира» was added in March and first priced in June
- **WHEN** a member reads the year by months
- **THEN** March to May list 1 «Квартира» in `unconverted` and June counts it

#### Scenario: Account of another wallet
- **WHEN** a member of W reads the net worth with `account=<an account of wallet X>`
- **THEN** there are no points and nothing of X is included

#### Scenario: Wallet without entries
- **WHEN** a member reads the net worth of `period=this-year` in a wallet without entries
- **THEN** there are no points, and `period` and `opening` are null

#### Scenario: A price that grows between trades
- **GIVEN** 10 units of a global bond held since 31 October, with market prices of 1 000 UAH on 31 October, 1 005 on 10 November and 1 010 on 20 November
- **WHEN** a member reads November by days, with `prices` `all` and with `market`
- **THEN** both rise from 10 000 through 10 050 to 10 100 UAH without any entry in November

#### Scenario: Own trade does not move the line
- **GIVEN** the same bond and an exchange of 1 more unit on 15 November at 1 040 UAH
- **WHEN** a member reads 15 November
- **THEN** with `all` the bonds are worth 11 440 UAH, and with `market` 11 055 UAH

#### Scenario: Market prices start inside the period
- **GIVEN** 10 units of a global bond bought in September at 1 020 UAH each, whose first market price is 1 050 UAH on 5 November
- **WHEN** a member reads September to November by months with `prices=market`
- **THEN** September and October are 10 200 UAH with the bond in `ownPriced`, and November is 10 500 UAH without it

### Requirement: Net worth tab
«Чиста вартість» SHALL show the net worth over time as a line, with a choice of the period, the accounts and folders,
the currency, the step and the prices, «Усі ціни» or «Ринкові ціни», kept in the address (`prices=market`; nothing means all, and another value is dropped). With no period it SHALL show «Цей рік». Above the chart are
the last value and its change since the opening one, as an amount and in whole percent of the opening one («—» when that is zero
or negative). What has no price SHALL be listed under the chart as «не враховано» for the marked point, the last one at first.
With «Ринкові ціни» the assets of that point valued by own prices SHALL be named in the same place as «За власними цінами».

Without a chosen and a reporting currency the tab SHALL offer to choose one. With accounts or folders chosen of which none exists
any more it SHALL say so instead of showing zeros; with no points it SHALL say that there is nothing to show yet, and for
a period that has not started, that it has not.

#### Scenario: Change over the year
- **GIVEN** the net worth was 200 000 UAH at the end of 2025 and is 250 000 UAH now
- **WHEN** a member opens «Чиста вартість»
- **THEN** it shows 250 000 ₴, +50 000 ₴ and +25 % since 31.12.2025, and the line of this year

#### Scenario: Only some accounts
- **WHEN** a member chooses the folder «Банки» and reloads the page
- **THEN** the line is of the accounts in «Банки»

#### Scenario: Filter kept between the tabs
- **GIVEN** «Доходи й витрати» filtered by «Минулий рік», the account «Mono Black» and the category «Кафе»
- **WHEN** a member opens «Чиста вартість» and returns
- **THEN** the net worth is of Mono Black for the last year, and after returning the category «Кафе» is still in the filter

#### Scenario: Market prices in a link
- **WHEN** a member chooses «Ринкові ціни», reloads the page, opens «Доходи й витрати» and returns
- **THEN** the line is still by market prices

#### Scenario: Own prices of the marked point
- **GIVEN** «Ринкові ціни» and a bond with own prices since September and market prices since November
- **WHEN** a member opens the year by months, and then marks October
- **THEN** at first no asset is named, and for October «За власними цінами» names the bond
