# wallets-analytics Specification

## Purpose

Read-only questions over the ledger in the `wallets` module: totals by category, account and subject and of the money put into assets and on deposits, over a period with a comparison period, selected by the shared ledger filter, and the analytics screen that shows them.

## Requirements

### Requirement: Totals by category
`GET /api/analytics/categories` (wallet route) SHALL take the ledger filter parameters
(`wallets-ledger-filter`), the comparison parameters and an optional `in=<assetId>`, and return
`{ period, compared, rows }`:
- `rows` holds `{ category, asset, amount, comparedAmount }` per category (an account of type
  `Income` or `Expense`) and asset: the sum of the **counted postings** of the period, and of the
  compared period;
- `period` is `{ from, to }`, the local dates the filter's period covers in the wallet's zone,
  both inclusive; an end that is open is null;
- `compared` is `{ from, to }` of the compared period, or null when nothing is compared;
  `comparedAmount` is null exactly when `compared` is.

Amounts SHALL be exact decimals in the ledger's sign: spending is positive on an expense category,
earned income is negative on an income category, and a refund reduces its category. Amounts in
different assets SHALL never be added. Without `in` nothing is converted; with it the sums follow
**Sums in one currency**. A row SHALL be left out when its amount and its
compared amount are both zero; a sum that is zero on one side only is `0`. Rows are ordered by
category, then asset. Retired categories are included. Amounts on `Unsorted` and other system
accounts are not categories and are not returned.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400);
`AssetNotFound` (NotFound, 404) for an `in` the wallet cannot see.

#### Scenario: Spending and income of a month
- **GIVEN** in November 2026 «Продукти» got +800 UAH and +200 UAH, «Подорожі» +50 EUR and «Зарплата» −40 000 UAH
- **WHEN** a member reads `GET /api/analytics/categories?from=2026-11-01&to=2026-11-30`
- **THEN** the rows are Продукти 1 000 UAH, Подорожі 50 EUR and Зарплата −40 000 UAH, `compared` is null and so is every `comparedAmount`

#### Scenario: Fee of a transfer is spending
- **GIVEN** a transfer between two accounts of 1 000 UAH with a fee of 10 UAH on «Комісії»
- **WHEN** a member reads the totals of its period
- **THEN** the only row is Комісії 10 UAH

#### Scenario: Refund reduces its category
- **GIVEN** «Одяг» has +2 000 UAH and a refund of −500 UAH in the period
- **WHEN** a member reads the totals
- **THEN** Одяг is 1 500 UAH

#### Scenario: Deleted and changed entries
- **GIVEN** an entry of 300 UAH on «Кафе» that was changed to 250 UAH, and another that was deleted
- **WHEN** a member reads the totals
- **THEN** Кафе is 250 UAH

#### Scenario: Local date decides the period
- **GIVEN** the wallet's zone is `Europe/Kyiv` and a spending at 2026-11-30T22:30Z
- **WHEN** a member reads the totals of `from=2026-12-01&to=2026-12-31`
- **THEN** the spending is counted, because it is 1 December in Kyiv

#### Scenario: Asset of another wallet as the currency
- **WHEN** a member of W reads the totals with `in=<a custom asset of wallet X>`
- **THEN** the response is `404` with `AssetNotFound`

#### Scenario: Other wallets
- **WHEN** a member of W reads the totals with `category=<a category of wallet X>`
- **THEN** the response is `200` with no rows, and no amount of X is ever included

### Requirement: Counted postings
The ledger filter SHALL select entries by its own rules. Of the matching entries, a posting SHALL be
counted when it is on an `Income` or `Expense` account and itself meets every one of these
dimensions the filter sets:
- categories (`category`, folders of kind `Income` or `Expense`): the posting is on one of them;
- assets: the posting is in one of them;
- subjects: the posting has one of them;
- tags: the entry or the posting itself has one of them;
- amount: the posting's absolute amount is within the range.

Search, period, kind and accounts describe the entry and SHALL NOT restrict its postings further.

#### Scenario: One line of a split receipt
- **GIVEN** an entry with Mono Black −1 000 UAH, Продукти +700 UAH and Побут +300 UAH
- **WHEN** a member reads the totals with `category=<Побут>`
- **THEN** the only row is Побут 300 UAH

#### Scenario: Spending from chosen accounts
- **GIVEN** that entry, and one with Privat −500 UAH and Продукти +500 UAH
- **WHEN** a member reads the totals with `account=<Mono Black>`
- **THEN** the rows are Продукти 700 UAH and Побут 300 UAH

#### Scenario: Subject on one line
- **GIVEN** an entry with Mono Black −1 000 UAH, Ремонт +600 UAH with the subject «Квартира» and Продукти +400 UAH
- **WHEN** a member reads the totals with `subject=<Квартира>`
- **THEN** the only row is Ремонт 600 UAH

#### Scenario: Tag on the entry or on the line
- **GIVEN** an entry tagged `trip=lviv` with Кафе +300 UAH and Готель +2 000 UAH, and an untagged entry with Кафе +100 UAH tagged `trip=lviv` and Продукти +400 UAH
- **WHEN** a member reads the totals with `tag=trip=lviv`
- **THEN** the rows are Кафе 400 UAH and Готель 2 000 UAH

### Requirement: Comparison period
The query SHALL take an optional comparison: `compare=previous`, or `compareFrom` and `compareTo`
(dates `YYYY-MM-DD` with a four-digit year, both inclusive, given together, `compareFrom` ≤
`compareTo`, not with `compare`). Invalid parameters SHALL be reported together with those of the
ledger filter as `ValidationFailed` (400), each naming its parameter. The compared sums use the same
filter with the compared period in place of its own, in the wallet's zone.

`previous` SHALL be:

| Period | Previous |
| --- | --- |
| `today` | yesterday |
| `this-week` | the same weekdays of the week before |
| `this-month`, `this-year` | the same days of the month or year before, from its first day; a day that month lacks is its last day |
| `last-12-months` | the same days a year before; a day that month lacks is its last day |
| `last-month`, `last-year` | the month or year before it |
| `last-30-days` | the 30 days before them |
| `from`–`to` of whole calendar months | as many whole months before them |
| any other `from`–`to` | as many days right before them |

With no period, or a range with an open end, there is no previous period: `compare=previous` SHALL
return `compared` null, not an error.

#### Scenario: This month against the same days of the last one
- **GIVEN** it is 2026-12-13 in the wallet's zone
- **WHEN** a member reads the totals with `period=this-month&compare=previous`
- **THEN** `period` is 2026-12-01 – 2026-12-13 and `compared` 2026-11-01 – 2026-11-13

#### Scenario: Shorter previous month
- **GIVEN** it is 2026-03-31
- **WHEN** a member reads the totals with `period=this-month&compare=previous`
- **THEN** `compared` is 2026-02-01 – 2026-02-28

#### Scenario: Whole months and other ranges
- **WHEN** a member compares `from=2026-10-01&to=2026-11-30` and `from=2026-11-10&to=2026-11-19` with the previous period
- **THEN** `compared` is 2026-08-01 – 2026-09-30 and 2026-10-31 – 2026-11-09

#### Scenario: Category only in the compared period
- **GIVEN** «Подарунки» has 900 UAH in November and nothing in December
- **WHEN** a member reads December compared with November
- **THEN** the row Подарунки has `amount` 0 and `comparedAmount` 900

#### Scenario: Invalid comparison
- **WHEN** a member reads the totals with `compare=previous&compareFrom=2026-11-01` and `amountMin=-5`
- **THEN** the response is `400` with `ValidationFailed` naming `compareFrom`, `compareTo` and `amountMin`

#### Scenario: Last 12 months against the year before
- **GIVEN** it is 2026-12-13
- **WHEN** a member reads the totals with `period=last-12-months&compare=previous`
- **THEN** `period` is 2026-01-01 – 2026-12-13 and `compared` 2025-01-01 – 2025-12-13

### Requirement: Analytics screen
«Аналітика» SHALL have the tabs «Доходи й витрати» (`/analytics`) and «Чиста вартість»
(`/analytics/net-worth`, **Net worth tab**). «Доходи й витрати» SHALL show the totals by category of the
current wallet in the chosen currency (**Analytics filter and address**), per the approved mockups
(`design/analytics/`, `design/analytics-trends/`):
- the chart of income and expenses over the period (**Income and expenses chart**);
- a summary per asset: «Доходи», «Витрати» and «Результат» (income minus expenses), each with the
  compared sum; in a chosen currency only that one, as what has no price is in the tables and under the chart;
- «Витрати» and «Доходи» as trees of folders and categories in the wallet's order, each row with the
  sum of the period, the compared sum and the difference; a folder shows the sums of everything in
  it and can be collapsed; folders and categories without sums are not shown; a retired category is
  marked «архів»;
- one line per asset within a row, the chosen currency first, then in the wallet's asset order. In a
  chosen currency a line in another asset is a sum without a price and is marked «не враховано».

Income and expenses SHALL both read as positive amounts, a sum of the opposite sign as negative. The
difference is the change in whole percent of the compared sum; when the compared sum is zero or
negative there is no percentage and «—» is shown. The meaning of a difference SHALL NOT be carried
by colour alone. The dates of both periods SHALL be shown above the sums.

Loading, failure with a retry, and emptiness are shown by the shared patterns; with no sums for the
filter the screen offers to reset it. The screen works on wide, tablet and phone layouts, in light
and dark themes, and by keyboard.

#### Scenario: Month by category
- **GIVEN** «Продукти» in the folder «Їжа» has 1 000 UAH this month and 800 UAH in the same days of the last one, and «Кафе» in it has 500 UAH and nothing
- **WHEN** a member opens «Аналітика»
- **THEN** «Їжа» shows 1 500 ₴, 800 ₴ and +88 %, «Продукти» 1 000 ₴, 800 ₴ and +25 %, and «Кафе» 500 ₴, 0 ₴ and «—»

#### Scenario: Sums in the reporting currency
- **GIVEN** the reporting currency is UAH and «Подорожі» has 3 000 UAH and, on days when 1 EUR is 50 UAH, 120 EUR
- **WHEN** a member opens «Аналітика»
- **THEN** «Подорожі» shows 9 000 ₴

#### Scenario: Sum without a price
- **GIVEN** «Подарунки» also has 2 units of a custom asset that has no price
- **WHEN** a member opens «Аналітика» in UAH
- **THEN** «Подарунки» shows them on a line of their own marked «не враховано», and no total in ₴ includes them

#### Scenario: Two assets stay apart
- **GIVEN** «Подорожі» has 3 000 UAH and 120 EUR in the period
- **WHEN** a member chooses «Кожна окремо»
- **THEN** its row shows 3 000 ₴ and 120 € on separate lines, and the summary has separate figures for UAH and EUR

### Requirement: Analytics filter and address
The screen SHALL use the ledger filter panel with all its dimensions, the chips and the address rules
of `wallets-ledger-filter`. With no period in the address it SHALL show «Цей місяць». The comparison
is chosen on the screen: «Попередній період» (the default), «Свої дати» or «Без порівняння», kept in
the address as nothing, `compareFrom` and `compareTo`, or `compare=none`. Without a comparison the
compared sums and differences are not shown; when there is no previous period the screen says so.
An invalid comparison in the address is dropped from it.

The currency is chosen on the screen among the wallet's currencies and «Кожна окремо». The default is
the reporting currency, kept in the address as nothing; another one is `in=<assetId>` and «Кожна
окремо» is `in=own`. Without a reporting currency the default is «Кожна окремо». An `in` that is not
among the wallet's currencies is dropped from the address. The step of the chart is `step`, nothing
meaning the one the server picks.

Switching the tab SHALL keep the period, the currency, and the accounts with their folders, also when
returning; a filter the tab «Чиста вартість» does not have is not applied there and is kept for the return.
«Кожна окремо» is not offered there: `in=own` reads as the reporting currency and is kept for the return.

#### Scenario: Shared link
- **WHEN** a member picks «Минулий місяць», the account «Mono Black» and «Без порівняння», and reloads the page
- **THEN** the same totals are shown, without a comparison

#### Scenario: Currency in a link
- **WHEN** a member chooses USD and reloads the page
- **THEN** the sums are still in dollars

#### Scenario: Wallet without a reporting currency
- **WHEN** a member of a wallet without a reporting currency opens `/analytics`
- **THEN** each asset is shown on its own, and in place of the chart they are told to choose a currency

#### Scenario: Default period
- **WHEN** a member opens `/analytics`
- **THEN** the sums of the current month are shown next to the same days of the last one, with the dates of both

### Requirement: From a sum to its entries
A category's sum in an asset SHALL link to «Операції» with the screen's filter, the period of that
sum, and the category and asset of that sum in place of the filter's categories (with the folders of
categories) and assets (with the folders of assets). A sum converted into a chosen currency SHALL keep
the filter's assets instead, because it is made of any of them. The compared sum links with the compared dates.
On the phone layout, where the compared sum is a note under the sum, only the sum of the period is a
link. A sum of zero is not a link.

#### Scenario: Entries behind a sum
- **GIVEN** the screen is filtered by the account «Mono Black» with the default period and «Кожна окремо»
- **WHEN** a member opens the 1 000 ₴ of «Продукти»
- **THEN** «Операції» opens with this month, Mono Black, Продукти and UAH in the filter and lists the entries of that sum

#### Scenario: Entries behind a converted sum
- **GIVEN** «Подорожі» shows 9 000 ₴ made of hryvnias and euros
- **WHEN** a member opens it
- **THEN** «Операції» lists the entries of «Подорожі» of the period in both currencies

#### Scenario: Entries behind a compared sum
- **WHEN** a member opens the compared 800 ₴ of «Продукти»
- **THEN** «Операції» opens with the dates of the compared period

### Requirement: Sums in one currency
When a query names a currency `in`, the counted postings SHALL first be summed per local day (in the
wallet's zone), category and asset, and each such sum converted by **Conversion** (`wallets-prices`) at
the end of that day; for today and later days, at the time of the request, so no price from the
future is used. Converted sums are added at full precision; rounding is display only.

A day's sum that has no price SHALL stay in its own asset. The totals by category return it as a row of
that asset beside the row in `in`, so a row in another asset than `in` is what is not counted;
it is never an error and never zero. The compared period is converted by its own days.

#### Scenario: Each day at its own price
- **GIVEN** «Подорожі» got 100 USD on 5 November, when 1 USD was 41 UAH, and 100 USD on 20 November, when it was 42 UAH
- **WHEN** a member reads the totals of November with `in=<UAH>`
- **THEN** the only row is Подорожі 8 300 UAH

#### Scenario: Price set during the day
- **GIVEN** a spending of 100 USD at 09:00 and a manual price of 43 UAH set at 18:00 of the same day
- **WHEN** a member reads the totals of that day with `in=<UAH>` the day after
- **THEN** the row is 4 300 UAH

#### Scenario: Priced only later
- **GIVEN** spendings of 1 unit of a custom asset on 5 and on 15 November and its first price, 200 UAH, on 10 November
- **WHEN** a member reads the totals of November with `in=<UAH>`
- **THEN** the category has a row of 200 UAH and a row of 1 unit of the asset

#### Scenario: The compared period at its own prices
- **GIVEN** 100 USD were spent on 5 October at 40 UAH and 100 USD on 5 November at 42 UAH
- **WHEN** a member reads November compared with October with `in=<UAH>`
- **THEN** the row has `amount` 4 200 and `comparedAmount` 4 000

### Requirement: Steps of a series
A series SHALL be split into the calendar steps `day`, `week` (from Monday), `month`, `quarter` or
`year` of the wallet's zone, one point per step without gaps, oldest first. A step is cut to the period, so
a point's `from` and `to` are the days it covers. `complete` SHALL be false when the step was cut by the
period or its last day is today or later.

Without `step` the system SHALL pick `day` for a period of at most 31 days, `week` for at most 182,
`month` for at most 1 096, `quarter` for at most 3 653 and `year` for a longer one, and return the step it used.
A series of more than 400 points SHALL be refused as `SeriesTooLong` (Invalid, 400) with the number of points and the limit.

#### Scenario: Unfinished month
- **GIVEN** it is 13 December 2026
- **WHEN** a member reads a series of `period=this-year` with `step=month`
- **THEN** there are 12 points, the last is 1–13 December with `complete` false, and November has `complete` true

#### Scenario: Step picked by the system
- **WHEN** a member reads `period=last-30-days`, and then `from=2025-01-01&to=2026-12-31`, without `step`
- **THEN** the steps are `day`, then `month`

#### Scenario: Too many points
- **WHEN** a member reads `from=2020-01-01&to=2026-12-31&step=day`
- **THEN** the response is `400` with `SeriesTooLong`, naming 2 557 points and the limit 400

### Requirement: Income and expenses over time
`GET /api/analytics/income-expenses` (wallet route) SHALL take the ledger filter parameters, `step` and
`in` (the wallet's reporting currency by default), and return `{ asset, step, period, points }`. A
point is `{ from, to, complete, income, expenses, unconverted }`:
- `income` and `expenses` are the sums of the counted postings of its days on `Income` and on `Expense`
  accounts, converted as **Sums in one currency** says; both are positive as a rule, and refunds make them smaller;
- `unconverted` lists `{ asset, income, expenses }` of what has no price.

An open start of the period SHALL become the first day with a counted posting, and an open end the later of
today and the last such day; with an open start and no counted postings there are no points. `period` is the
dates used, or null without points.

Over any period the sums of the points SHALL equal those of `GET /api/analytics/categories` with the same filter and `in`.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400),
`SeriesTooLong` (Invalid, 400), `AssetNotFound` (NotFound, 404), `ValuationAssetRequired` (Conflict, 409)
without `in` and a reporting currency.

#### Scenario: Months of a year
- **GIVEN** October has income 40 000 UAH and expenses 30 000 UAH, and November has no income and expenses 100 USD at 42 UAH
- **WHEN** a member reads `from=2026-10-01&to=2026-11-30&step=month&in=<UAH>`
- **THEN** the points are 40 000 and 30 000, then 0 and 4 200

#### Scenario: Equal to the totals
- **GIVEN** entries in several assets and categories, refunds and sums without a price among them
- **WHEN** a member reads the series and the totals by category with the same filter and `in`
- **THEN** the income, the expenses and the unconverted sums of all points add up to those of the totals

#### Scenario: All time
- **GIVEN** the first spending was on 10 March 2024 and it is 13 December 2026
- **WHEN** a member reads the series without a period
- **THEN** `period` is 2024-03-10 – 2026-12-13 and the step is `month`

#### Scenario: Other wallets
- **WHEN** a member of W reads the series with `category=<a category of wallet X>`
- **THEN** no amount of X is included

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

### Requirement: Charts
Charts SHALL be components of the design system, usable by any screen, in two forms: bars (income and
expenses in pairs, one of them alone, or their result alone, below the zero line when negative) and a line with its area (a value over time). Each SHALL:
- draw its values on an axis with round amounts that all read differently, zero included for bars, and dates of the step under it;
- mark a point with `complete` false apart from the others, not by colour alone;
- show the dates and exact amounts of a point on hover, tap, and the arrow keys, `Home` and `End` when focused,
  and read them out to screen readers;
- have a legend when it has more than one series or marked points, and tell them apart not by colour alone;
- on a line, draw a step without a value as a dashed level line at the last known one, never as a value of its own: marking skips it and the table has no row for it;
- have a text name and a table of the same figures, opened by «Показати таблицею»;
- fit a phone without sideways scrolling, and work in the light and the dark theme.

Amounts in the readout and the table SHALL be formatted from the exact decimals, never from the drawn position.

#### Scenario: Reading a chart by keyboard
- **GIVEN** the chart of a year by months in focus
- **WHEN** a member presses the right arrow
- **THEN** the next month is marked, and its dates, income, expenses and result are shown and read out

#### Scenario: The same figures as a table
- **WHEN** a member chooses «Показати таблицею»
- **THEN** every point is a row with its dates and amounts, and the unfinished one is marked «неповний»

#### Scenario: Bars of expenses alone
- **GIVEN** a chart of only the expenses of a year by months
- **WHEN** a member marks a month and then chooses «Показати таблицею»
- **THEN** both show the dates and the expenses, without income and without a result

#### Scenario: Bars of the result
- **GIVEN** a chart of only the result of a year by months, one month of it negative
- **WHEN** a member marks that month and then chooses «Показати таблицею»
- **THEN** the readout shows its dates and the result with a minus, and the table the income, the expenses and the result of every month

#### Scenario: Steps without a value
- **GIVEN** a line by days with values on Monday and Thursday only
- **WHEN** a member marks Monday and presses the right arrow
- **THEN** Thursday is marked, and between the two the line is dashed at Monday's value

### Requirement: Income and expenses chart
«Доходи й витрати» SHALL show the income and expenses of the screen's filter and currency as pairs of bars, with
a choice of the step «Автоматично», «Дні», «Тижні», «Місяці», «Квартали» or «Роки»; a step that would give more than
400 points is not offered. What has no price SHALL be listed under the chart as «не враховано». With
«Кожна окремо» the screen SHALL say that the chart needs one currency and offer to choose it.

The chart SHALL load and fail on its own, with a retry, without hiding the totals.

#### Scenario: A year by months
- **GIVEN** the reporting currency is UAH
- **WHEN** a member picks «Цей рік»
- **THEN** the chart has a pair of bars per month up to now, the current month marked as unfinished, and the sums of the bars equal the summary

#### Scenario: Chart without a currency
- **WHEN** a member chooses «Кожна окремо»
- **THEN** the tables list each asset, and in place of the chart they are told to choose a currency

#### Scenario: The chart fails
- **WHEN** reading the series fails and the totals are read
- **THEN** the tables are shown, and in place of the chart the failure with «Спробувати ще раз»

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

### Requirement: Account of a sum
In the totals by account every counted posting SHALL belong to exactly one of: an account, «several accounts» or
«no account». The **accounts of an entry** are its `Asset`, `Liability` and `Equity` accounts without a system role, each with the
sum of its postings per asset. The account of a counted posting is looked for among them in this order, and the first
step that finds any decides:

1. those whose sum in the posting's asset has the opposite sign to the posting;
2. those with a sum of the opposite sign in any asset;
3. all of them.

One account found is the account of the posting; more than one is «several accounts»; an entry without such accounts
is «no account». An amount SHALL never be split between accounts or counted twice.

#### Scenario: Paid from one account
- **GIVEN** an entry with Mono Black −1 000 UAH, Продукти +700 UAH and Побут +300 UAH
- **WHEN** a member reads the totals by account of its period
- **THEN** the only row is Mono Black, `Expense`, 1 000 UAH

#### Scenario: Fee of a transfer
- **GIVEN** a transfer with Mono Black −1 010 UAH, Privat +1 000 UAH and Комісії +10 UAH
- **WHEN** a member reads the totals by account
- **THEN** the 10 UAH are on Mono Black

#### Scenario: Tax taken from income
- **GIVEN** an entry with Зарплата −40 000 UAH, Податки +8 000 UAH and Mono Black +32 000 UAH
- **WHEN** a member reads the totals by account
- **THEN** Mono Black has `Income` −40 000 UAH and `Expense` 8 000 UAH

#### Scenario: Paid in another currency
- **GIVEN** an entry with Mono Black −5 000 UAH, Конвертація +5 000 UAH and −100 EUR, and Подорожі +100 EUR
- **WHEN** a member reads the totals by account
- **THEN** the row is Mono Black, `Expense`, 100 EUR

#### Scenario: Refund
- **GIVEN** an entry with Одяг −500 UAH and Mono Black +500 UAH
- **WHEN** a member reads the totals by account
- **THEN** Mono Black has `Expense` −500 UAH

#### Scenario: Paid from two accounts
- **GIVEN** an entry with Mono Black −600 UAH, «Готівка» −400 UAH and Ресторани +1 000 UAH
- **WHEN** a member reads the totals by account
- **THEN** the 1 000 UAH are in the row of several accounts, and neither Mono Black nor «Готівка» has any of them

#### Scenario: No account of the wallet's own
- **GIVEN** an entry with Нерозібране −200 UAH and Кафе +200 UAH
- **WHEN** a member reads the totals by account
- **THEN** the 200 UAH are in the row without an account

### Requirement: Totals by account
`GET /api/analytics/accounts` (wallet route) SHALL take the parameters of `GET /api/analytics/categories` with the same
rules, and return `{ period, compared, rows }` with the same `period` and `compared`. `rows` holds
`{ source, account, type, asset, amount, comparedAmount }`: the sum of the counted postings per **Account of a sum**,
`type` of their category (`Income` or `Expense`) and asset. `source` is `Account`, `Several` or `None`; `account` is null
exactly when `source` is not `Account`. Signs, zero rows, `comparedAmount` and **Sums in one currency** are as in the
totals by category. Rows are ordered by source in that order, account, type (`Income` first), then asset.

For the same parameters the rows SHALL add up, per `type` and asset, to the totals by category. The filter selects
entries and counted postings as before: `account` selects entries by any of their postings, so a row of another account is possible.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400);
`AssetNotFound` (NotFound, 404) for an `in` the wallet cannot see.

#### Scenario: Adds up to the categories
- **GIVEN** entries of every scenario of **Account of a sum**, in several assets, some without a price
- **WHEN** a member reads both totals with the same filter, comparison and `in`
- **THEN** the sums per type and asset are equal, in the period and in the compared one

#### Scenario: Account only in the compared period
- **GIVEN** Privat paid 900 UAH in November and nothing in December
- **WHEN** a member reads December compared with November
- **THEN** Privat has `amount` 0 and `comparedAmount` 900

#### Scenario: Totals by account of another wallet
- **WHEN** a member of W reads the totals with `account=<an account of wallet X>`
- **THEN** the response is `200` with no rows, and no amount of X is ever included

### Requirement: Totals by subject
`GET /api/analytics/subjects` (wallet route) SHALL be the same with rows
`{ subject, type, asset, amount, comparedAmount }`, summed per subject of the counted posting itself; `subject` is null for
postings without one. A subject on another posting of the entry does not count. Rows are ordered by subject, those without one
last, then type (`Income` first) and asset. The rows SHALL add up to the totals by category in the same way.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400);
`AssetNotFound` (NotFound, 404).

#### Scenario: Lines with and without a subject
- **GIVEN** an entry with Mono Black −1 000 UAH, Ремонт +600 UAH with the subject «Квартира» and Продукти +400 UAH
- **WHEN** a member reads the totals by subject
- **THEN** «Квартира» has `Expense` 600 UAH and the row without a subject 400 UAH

#### Scenario: A subject that earns and costs
- **GIVEN** «Квартира» has rent of −15 000 UAH on an income category and +600 UAH on «Ремонт»
- **WHEN** a member reads the totals by subject
- **THEN** it has a row `Income` −15 000 UAH and a row `Expense` 600 UAH

#### Scenario: Totals by subject of another wallet
- **WHEN** a member of W reads the totals with `subject=<a subject of wallet X>`
- **THEN** the response is `200` with no rows

### Requirement: Grouping on the analytics screen
«Доходи й витрати» SHALL offer the grouping «Категорії» (the default), «Рахунки» or «Об'єкти», per the approved mockups
(`design/analytics-groupings/`). It is kept in the address as nothing, `groupBy=accounts` or `groupBy=subjects`; another value is
dropped from it. The grouping SHALL change only the tables «Витрати» and «Доходи»: the filter, the comparison, the currency, the chart and
the summary stay, and the summary is equal in every grouping. Switching to «Чиста вартість» and back keeps it.

With «Рахунки» and «Об'єкти» each table is the tree of the wallet's folders of accounts or of subjects, with the rows, columns,
assets and marks of the tables by category. After the tree come «Кілька рахунків» and «Без рахунку», or «Без об'єкта», when they have
sums. The screen SHALL say in a short note how a sum gets its account.

In every grouping «Згорнути все» SHALL collapse all folders, so that the top-level folders remain as the sums by folder, and
«Розгорнути все» SHALL open them. Neither is offered without folders in the tables. Which folders are collapsed is not in the address.

A sum of an account or a subject SHALL link to «Операції» like a category's sum, with the account or the subject in place of the filter's
accounts or subjects (with the folders of that kind), and the filter's categories kept. The list holds every entry of the sum and may hold
others of that account or subject, such as transfers. Sums of «Кілька рахунків», «Без рахунку» and «Без об'єкта» are not links.

#### Scenario: Spending by account
- **GIVEN** Mono Black and Mono White in the folder «MonoBank» paid 1 000 UAH and 500 UAH this month, and 300 UAH were paid from two accounts
- **WHEN** a member chooses «Рахунки»
- **THEN** «Витрати» shows «MonoBank» 1 500 ₴ with both accounts in it, then «Кілька рахунків» 300 ₴, and the total 1 800 ₴ as with «Категорії»

#### Scenario: Grouping in a link
- **WHEN** a member chooses «Об'єкти», reloads the page, opens «Чиста вартість» and returns
- **THEN** the sums are still by subject

#### Scenario: Only the folders
- **WHEN** a member chooses «Згорнути все»
- **THEN** each table shows the top-level folders with their sums and what is in no folder, and «Розгорнути все» is offered

#### Scenario: Entries of an account
- **GIVEN** the screen is grouped by «Рахунки» and filtered by the category «Кафе»
- **WHEN** a member opens the sum of Mono Black
- **THEN** «Операції» opens with the period, Mono Black and «Кафе» in the filter

#### Scenario: Wallet without subjects
- **WHEN** a member of a wallet without subjects chooses «Об'єкти»
- **THEN** each table shows only «Без об'єкта», with the sums of the total

### Requirement: Money put into assets
The system SHALL tell what was paid for assets and received for them from the postings on `Conversion`, by entry. An asset of the type `Fiat` is **money**; an asset of any other type is a **holding**. An entry whose `Conversion` postings have a non-zero sum in a holding is a **trade**, and its amounts are:

| Holdings with a non-zero sum | Amounts |
| --- | --- |
| one | its sums of money, all on that holding |
| two, and no money | the sum of the given one (positive on `Conversion`), on the received one, and the same with the opposite sign on the given one |
| otherwise | its sums of money, on «several assets» |

An amount SHALL be positive when it was paid and negative when it was received; it is what the entry says, never a later price. An amount SHALL NOT be split between holdings or counted twice.
An exchange of money for money, a transfer, an opening balance, a holding received as income and a fee are not trades; a fee of a trade stays an expense.

A trade is counted whole when its entry matches the ledger filter. With categories or folders of categories in the filter no trade SHALL be counted, as a trade is not on a category.

#### Scenario: Bond bought with a fee
- **GIVEN** an exchange with Mono White −10 050 UAH, Комісії +50 UAH, Conversion +10 000 UAH and −10 «Bond B», and Mono Savings +10 «Bond B»
- **WHEN** a member reads what was put into assets
- **THEN** «Bond B» has 10 000 UAH, and the 50 UAH are only an expense

#### Scenario: Sale and redemption
- **GIVEN** «Fund A» bought for 2 000 UAH and sold for 7 000 UAH in the period, and «Bond B» redeemed for 10 000 UAH
- **WHEN** a member reads what was put into assets
- **THEN** «Fund A» has −5 000 UAH and «Bond B» −10 000 UAH

#### Scenario: Reinvested payment
- **GIVEN** an income entry of a fund of 110 UAH with 15.40 UAH of taxes, of which 94.50 UAH bought new units of «Fund A»
- **WHEN** a member reads what was put into assets
- **THEN** «Fund A» has 94.50 UAH

#### Scenario: One holding for another
- **GIVEN** 1 BTC exchanged for 20 ETH when 1 BTC was worth 4 000 000 UAH
- **WHEN** a member reads what was put into assets in UAH
- **THEN** ETH has 4 000 000 UAH and BTC −4 000 000 UAH

#### Scenario: Two holdings in one entry
- **GIVEN** an entry with 5 000 UAH paid for units of «Fund A» and «Fund C» together
- **WHEN** a member reads what was put into assets
- **THEN** the 5 000 UAH are on several assets, and neither fund has any of them

#### Scenario: Money for money
- **GIVEN** 4 200 UAH exchanged for 100 USD
- **WHEN** a member reads what was put into assets
- **THEN** nothing is counted

#### Scenario: Filter by a category
- **GIVEN** a bond bought with a fee on Комісії
- **WHEN** a member reads what was put into assets with the category Комісії
- **THEN** nothing is counted

### Requirement: Money put on deposits
The system SHALL tell what was put on each **deposit account** (the account of a subject with deposit terms, retired ones included) as the sum of its postings in assets of the type `Fiat`: positive when more was put on it than taken, negative otherwise. Interest left on the
deposit counts as put on it, as it is income too; interest paid out to another account does not. Deposits in an asset of another type are a holding and count only as **Money put into assets**.

Entries with a posting on `Opening` or `Unsorted` SHALL NOT be counted. An entry is counted whole when it matches the ledger filter, and never with categories or folders of categories in the filter.

#### Scenario: Topped up and partly taken
- **GIVEN** 5 000 UAH moved from Mono Black to the deposit account «Скарбничка» and 1 000 UAH moved back in the period
- **WHEN** a member reads what was put on deposits
- **THEN** «Скарбничка» has 4 000 UAH

#### Scenario: Interest that stays
- **GIVEN** a recorded accrual of 200 UAH with 46 UAH of taxes, capitalized on «Скарбничка»
- **WHEN** a member reads what was put on deposits
- **THEN** «Скарбничка» has 154 UAH

#### Scenario: Interest paid out
- **GIVEN** a recorded accrual of «Строковий» paid out to Mono Black
- **WHEN** a member reads what was put on deposits
- **THEN** «Строковий» has nothing of it

#### Scenario: Deposit returned
- **GIVEN** a deposit of 20 000 UAH opened a year ago and returned to Mono Black in the period
- **WHEN** a member reads what was put on deposits
- **THEN** it has −20 000 UAH

#### Scenario: Opening balance of a deposit
- **GIVEN** the opening balance of 10 000 UAH of a deposit account dated in the period
- **WHEN** a member reads what was put on deposits
- **THEN** nothing is counted

### Requirement: Totals of placed money
`GET /api/analytics/placements` (wallet route) SHALL take the parameters of `GET /api/analytics/categories` with the same rules, and return `{ period, compared, rows }` with the same `period` and `compared`. `rows` holds
`{ kind, placed, deposit, asset, amount, comparedAmount }`, the sums of **Money put into assets** and **Money put on deposits** in the asset they were paid in:

| `kind` | Row of |
| --- | --- |
| `Asset` | one holding: `placed` is its id |
| `SeveralAssets` | several assets |
| `Deposit` | one deposit account: `deposit` is its id |

`placed` and `deposit` are null otherwise. Zero rows, `comparedAmount` and **Sums in one currency** are as in the totals by category; what has no price stays in its own asset. Rows are ordered by kind in this order, `placed` or `deposit`, then asset.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400); `AssetNotFound` (NotFound, 404) for an `in` the wallet cannot see.

#### Scenario: Paid in two currencies
- **GIVEN** «Fund A» bought for 1 000 UAH, and for 100 USD on a day when 1 USD was 42 UAH
- **WHEN** a member reads the totals, and then with `in=<UAH>`
- **THEN** «Fund A» has the rows 1 000 UAH and 100 USD, and then one row of 5 200 UAH

#### Scenario: Cost, not value
- **GIVEN** «Bond B» bought for 10 000 UAH whose market price of the same day makes it worth 10 200 UAH
- **WHEN** a member reads the totals with `in=<UAH>`
- **THEN** «Bond B» has 10 000 UAH

#### Scenario: What is left is the change of money
- **GIVEN** entries only in UAH without unsorted ones and opening balances, with income, expenses, trades and deposits
- **WHEN** a member reads the totals by category and the totals of placed money of the same period
- **THEN** income minus expenses minus the placed money equals the change of the balances in UAH of the accounts that are not deposits

#### Scenario: Placed money of another wallet
- **WHEN** a member of W reads the totals with `account=<an account of wallet X>`
- **THEN** the response is `200` with no rows, and no amount of X is ever included
