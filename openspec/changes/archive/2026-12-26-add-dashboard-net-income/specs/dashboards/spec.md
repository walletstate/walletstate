## ADDED Requirements

### Requirement: Result over time
With `show` `Result` «Витрати й доходи в часі» SHALL draw one bar per step of the result, income minus expenses, below the zero line when it is
negative, per the approved mockups (`design/dashboard-net-income/`). Both sides count as shown: what has no price on either is listed, and the card says that there are none only
when both sides of every point are zero. The readout SHALL give the result with its sign, and the table the income, the expenses and the
result of each step and of the period; both mark a step with a sum that has no price as «не все враховано». The sign SHALL NOT be told by colour alone.

With subjects or folders of subjects in the filter the result is that of these subjects together, by **Counted postings** of `wallets-analytics`: income and
expenses recorded on them, withheld taxes included.

The editor SHALL offer «Результат» in «Показувати». While it is chosen and the filter's categories and folders of categories are all of income, or all of expenses, the editor SHALL
say that the other side is not counted; the card can still be saved.

#### Scenario: Net income of a subject
- **GIVEN** the subject «Фонд Оренда» with dividends of 1 000 UAH and a withheld tax of 180 UAH on it in October, and 1 200 UAH and 216 UAH in November
- **WHEN** a member opens a card filtered by «Фонд Оренда» from 1 October to 30 November with `show` `Result` and `step` `month`
- **THEN** it draws 820 and 984, and the table has the income, the expenses and the result of each month and 1 804 ₴ in total

#### Scenario: Month below zero
- **GIVEN** the subject «Квартира» with rent of 15 000 UAH and repairs of 22 000 UAH in November
- **WHEN** a member marks November on a card of the result of «Квартира»
- **THEN** the bar goes down from the zero line, and the readout says −7 000 ₴

#### Scenario: Income and expenses that cancel out
- **GIVEN** the only sums of the period are 500 UAH of income and 500 UAH of expenses in November
- **WHEN** a member opens the card
- **THEN** the chart is drawn, and November reads 0 ₴

#### Scenario: Equal to the totals by subject
- **GIVEN** a card of the result of the folder «Інвестиції» in UAH
- **WHEN** a member opens «Аналітика» with the same filter and currency, grouped by «Об'єкти»
- **THEN** its income minus its expenses equals the sum of the bars

#### Scenario: Categories of one side
- **GIVEN** the editor of a card with «Доходи» filtered by the category «Дивіденди»
- **WHEN** a member chooses «Результат»
- **THEN** the editor says that expenses are not counted because of the chosen categories, and says it no more after the category is removed

## MODIFIED Requirements

### Requirement: Card types
`content` SHALL be one of the types below, told apart by its field `type`. An unknown `type` is a
malformed body (`InvalidRequest`, 400). The one other value is `Unsupported`, the placeholder of a stored
card (**Cards this version cannot read**); it is never stored.

| `type` | Settings |
| --- | --- |
| `NetWorth` | `accounts`, `folders`; `currencies`: 0–3 distinct asset ids, none meaning the wallet's reporting currency; `prices` |
| `Balances` | `accounts`, `folders`; `currency`: an optional asset id to value the lines in |
| `IncomeExpenses` | `filter` (**Saved ledger filter of a card**); `compare`: `Previous` or `None`; `currency`: an optional asset id, none meaning each asset on its own |
| `TopCategories` | `filter`; `side`: `Expenses` or `Income`; `groupBy`: `Categories` or `Folders`; `limit`: 3–10; `currency`: as of `IncomeExpenses`; `view`: optional, `Bars` or `Pie`, none meaning `Bars`; with `Pie` the `limit` is 3–8 |
| `Entries` | `filter`, whose period is optional; `limit`: 3–20 |
| `Unsorted` | none |
| `UpcomingPayments` | `subjects`, `folders`; `days`: `30`, `90`, `180` or `365`; `limit`: 3–20 |
| `NetWorthTrend` | `accounts`, `folders`; `period`, or `from` and `to`, by the rules of the ledger filter, one of them required; `step`; `currency`; `prices` |
| `IncomeExpensesTrend` | `filter`; `show`: `Both`, `Expenses`, `Income` or `Result`; `step`; `currency` |
| `Allocation` | `accounts`, `folders`; `groupBy`: `Types`, `Accounts`, `Folders` or `Assets`; `currency`: an optional asset id, none meaning the wallet's reporting currency; `prices` |

In the two types of charts `step` is optional: `day`, `week`, `month`, `quarter` or `year`, none meaning the
one the server picks; `currency` is an optional asset id, none meaning the wallet's reporting currency. `prices` of the
two types of net worth and of `Allocation` is optional: `All` or `Market`, none meaning `All`.

`accounts` and `folders` are the accounts dimension of the ledger filter
(`wallets-ledger-filter`): each at most 50 distinct ids, a folder standing for every account in
it and its sub-folders when the card is shown. With both empty the card covers every `Asset` and
`Liability` account. `subjects` and `folders` of `UpcomingPayments` are the subjects dimension in the
same way; with both empty the card covers every deposit and holding of the wallet. Every list SHALL be
sent; a missing one is refused as required.

Ids in a card, those of a `filter` included, SHALL NOT be checked against the wallet: an id that is
not in the current wallet (unknown, deleted or of another wallet) is stored and matches nothing
when the card is shown, as in the ledger filter. Further types SHALL be addable without changing
stored cards.

#### Scenario: Too many currencies
- **WHEN** a member saves a `NetWorth` card with four currencies
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.currencies`

#### Scenario: Id outside the wallet
- **WHEN** a member of W saves a `Balances` card with an account of wallet X
- **THEN** the dashboard is saved, and showing the card reveals nothing of X

#### Scenario: Category outside the wallet
- **WHEN** a member of W saves a `TopCategories` card with a category of wallet X
- **THEN** the dashboard is saved, and showing the card reveals nothing of X

#### Scenario: Limit out of range
- **WHEN** a member saves a `TopCategories` card with `limit` 11
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.limit`

#### Scenario: Too many slices
- **WHEN** a member saves a `TopCategories` card with `view` `Pie` and `limit` 9
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.limit`

#### Scenario: Top categories stored without a view
- **GIVEN** a `TopCategories` card with `limit` 10 stored before it had the setting `view`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** it is returned without a view and shows the list, as before

#### Scenario: Days that are not offered
- **WHEN** a member saves an `UpcomingPayments` card with `days` 45 and `limit` 2
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.days` and `cards[0].content.limit`

#### Scenario: Omitted subjects
- **WHEN** an `UpcomingPayments` card is sent without `subjects`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.subjects` as required

#### Scenario: Cards stored before
- **GIVEN** a dashboard saved before these types existed
- **WHEN** a member lists dashboards
- **THEN** its cards are returned as they were saved

#### Scenario: Sums stored without a currency
- **GIVEN** an `IncomeExpenses` and a `TopCategories` card stored before they had the setting `currency`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** both are returned without a currency and show each asset on its own, as before

#### Scenario: Chart without a period
- **WHEN** a member saves a `NetWorthTrend` card without `period`, `from` and `to` and with `step` `decade`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.period` as required and `cards[0].content.step`

#### Scenario: Currency outside the wallet
- **WHEN** a member of W saves a chart card whose `currency` is a custom asset of wallet X
- **THEN** the dashboard is saved, and the card says that its currency is not available and reveals nothing of X

#### Scenario: Unknown price source
- **WHEN** a member saves a `NetWorthTrend` card with `prices` `Manual`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.prices`

#### Scenario: Net worth cards stored without a price source
- **GIVEN** a `NetWorth` and a `NetWorthTrend` card stored before they had the setting `prices`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** both are returned without it and show the same figures as before

#### Scenario: Unknown grouping
- **WHEN** a member saves an `Allocation` card with `groupBy` `Colours`
- **THEN** the response is `400` and nothing is stored

#### Scenario: Allocation without folders
- **WHEN** an `Allocation` card is sent without `folders`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.folders` as required

#### Scenario: Unknown side of a chart
- **WHEN** a member saves an `IncomeExpensesTrend` card with `show` `Profit`
- **THEN** the response is `400` and nothing is stored

### Requirement: Income and expenses over time card
«Витрати й доходи в часі» SHALL draw the answer of `GET /api/analytics/income-expenses` for the card's filter, step and
currency as the bars of **Charts**: pairs with `show` `Both`, one bar per step with `Expenses`, `Income` or `Result`. What has no
price on the shown side SHALL be listed as «не враховано» for the whole period. When every point of the shown side is zero and nothing is left without a price,
the card SHALL say that there are none in the period.

#### Scenario: Expenses of a category by months
- **GIVEN** «Кафе» with 500 UAH in October, 700 UAH in November and 300 UAH by 13 December
- **WHEN** a member opens a card filtered by «Кафе» from 1 October to 31 December with `show` `Expenses` and `step` `month`
- **THEN** it draws 500, 700 and 300, December marked as unfinished, and no income

#### Scenario: Equal to the sums beside it
- **GIVEN** a «Витрати й доходи» and a «Витрати й доходи в часі» card with the same filter in UAH
- **WHEN** a member opens the dashboard
- **THEN** the income and the expenses of all bars add up to the sums of the first
