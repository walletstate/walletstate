## ADDED Requirements

### Requirement: Money flow card
«Рух коштів» SHALL show where the money of the filter's period came from and where it went, in one currency (the card's or the reporting one): the income and the expenses from `GET /api/analytics/categories`, and what was put into assets and on deposits from
`GET /api/analytics/placements`, both with the card's filter and its currency as `in`.

With `groupBy` `Folders` a **row** is a top-level folder with everything in it, or a category, an asset or a deposit account outside folders; with `Categories` it is a category, an asset or a deposit account. Rows with a sum of zero are left out. The rows have two sides:
- **«Звідки»:** the income; the expense rows with a sum below zero, under «Повернення витрат»; the assets with more received than paid, under «З продажу активів»; the deposits with more taken than put, under «Знято з депозитів»;
- **«Куди»:** the expenses («Витрачено»); the assets with more paid than received («Інвестовано»); the deposits with more put than taken («На депозити»); the income rows with a sum below zero, under «Повернуто доходи».

The side with the smaller sum SHALL also have the **difference**, so that both sides are equal: «Залишилось» in «Куди», or «Із залишків» in «Звідки». When the filter sets more than the period, both are called «Різниця». All amounts are shown as positive; a
**share** is a part of the whole side, the difference included, in whole percent («<1 %» for a smaller one).

On each side the rows of one kind stand together, in the order above, and within a kind by amount, largest first, equal ones in the wallet's order. At most `limit` rows of a kind are shown and the others as one row «Решта» with their number, sum and share, except that a
single one is shown itself. The difference comes last and is not counted in the limit. A retired category is marked «архів». Sums on several assets are one row «Кілька активів».

The card SHALL also show «Доходи», «Витрати», «Інвестовано» (paid less received), «На депозити» (put less taken) and the difference: income less the other three. «Інвестовано» and «На депозити» are left out when they are zero, and «Із залишків» is shown as positive. Income and expenses SHALL equal those of «Витрати й доходи» with the same filter and currency. The card SHALL NOT say or suggest which income
paid for which expense, asset or deposit.

Transfers between own accounts other than deposits, exchanges of money for money, opening balances and unsorted entries SHALL NOT be rows. With a difference the card SHALL say what it covers: money that stayed on the accounts, or that came from
earlier balances; and when it is «Різниця», that it is the difference within the filter.

What has no price SHALL be listed as «не враховано», income, expenses, invested and deposits told apart, and never counted as zero; what was paid and what was received for assets, or put on and taken from deposits, are listed apart, the latter below zero. Without a chosen and a reporting currency the card SHALL offer to choose one. When either of the two reads fails, the card shows the failure.

A category SHALL link to its entries and a folder to those of its categories, as in «Топ категорій»; an asset and a folder of assets in the same way, with these assets in place of the filter's and without its limits of the amount, which are of the money paid; a deposit and a folder of accounts with the deposit accounts in place of the filter's accounts. «Решта», «Кілька активів» and the difference have no link. The card links to
«Операції» and, without a comparison, to «Аналітика» as a card of sums does. A preview has no links.

#### Scenario: Month with money spent, invested, deposited and left
- **GIVEN** this month income of 40 000 UAH in «Робота» and 10 000 UAH in «Оренда», expenses of 18 000 UAH in «Дім», 12 000 UAH in «Їжа» and 5 000 UAH on Таксі outside folders, 6 000 UAH paid for a bond in the folder «Облігації» and 3 000 UAH for «Fund A» outside folders, and 4 000 UAH moved to the deposit «Скарбничка»
- **WHEN** a member opens a card by folders
- **THEN** «Звідки» has «Робота» 80 % and «Оренда» 20 %; «Куди» has «Дім» 36 %, «Їжа» 24 % and Таксі 10 %, then «Облігації» 12 % and «Fund A» 6 %, then «Скарбничка» 8 %, then «Залишилось» 2 000 ₴ 4 %; and the card shows expenses of 35 000 ₴, invested 9 000 ₴ and 4 000 ₴ put on deposits

#### Scenario: Spent and invested above income
- **GIVEN** income of 20 000 UAH, expenses of 16 000 UAH and 10 000 UAH paid for a bond
- **WHEN** a member opens the card
- **THEN** «Звідки» has the income with 77 % and «Із залишків» 6 000 ₴ with 23 %, and «Куди» has the expenses and the bond, without a difference

#### Scenario: Sold for more than was bought
- **GIVEN** income of 10 000 UAH, expenses of 6 000 UAH, and «Fund A» bought for 2 000 UAH and sold for 7 000 UAH
- **WHEN** a member opens the card
- **THEN** «Звідки» has the income 67 % and «Fund A» 5 000 ₴ 33 % under «З продажу активів», «Куди» has the expenses 40 % and «Залишилось» 9 000 ₴ 60 %, and invested is −5 000 ₴

#### Scenario: Deposit returned in the period
- **GIVEN** income of 10 000 UAH, expenses of 6 000 UAH and a deposit of 20 000 UAH returned to an account
- **WHEN** a member opens the card
- **THEN** «Звідки» has the income 33 % and the deposit 20 000 ₴ 67 % under «Знято з депозитів», and «Куди» has the expenses 20 % and «Залишилось» 24 000 ₴ 80 %

#### Scenario: Refund above spending
- **GIVEN** Зарплата 10 000 UAH, Продукти 4 000 UAH and Одяг −500 UAH
- **WHEN** a member opens a card by categories
- **THEN** «Звідки» has Зарплата 95 % and Одяг 500 ₴ 5 % under «Повернення витрат», «Куди» has Продукти 38 % and «Залишилось» 6 500 ₴ 62 %, and the card shows income 10 000 ₴ and expenses 3 500 ₴

#### Scenario: More rows than the limit
- **GIVEN** expenses of 500, 400, 300, 200 and 100 UAH in five folders and one asset bought
- **WHEN** a member opens a card with `limit` 3
- **THEN** «Куди» has the three largest folders, «Решта» with the number 2 and 300 ₴, and the asset

#### Scenario: By categories and assets
- **GIVEN** Продукти 1 000 UAH and Кафе 500 UAH in the folder «Їжа», and two bonds bought in the folder «Облігації»
- **WHEN** a member opens a card with `groupBy` `Categories`
- **THEN** «Куди» has Продукти, Кафе and both bonds, and neither folder

#### Scenario: The same figures as the card beside it
- **GIVEN** a «Витрати й доходи» and a «Рух коштів» card with the same filter and currency, with refunds and several assets in the period
- **WHEN** a member opens the dashboard
- **THEN** the income and the expenses of both are equal, and the two sides of the flow are equal to each other

#### Scenario: Transfers and exchanges of money
- **GIVEN** this month income of 30 000 UAH, 5 000 UAH moved to another own card with a fee of 10 UAH, 4 000 UAH exchanged for dollars, and «Fund A» bought for 20 000 UAH
- **WHEN** a member opens the card
- **THEN** «Куди» has the fee of 10 ₴, «Fund A» 20 000 ₴ and «Залишилось» 9 990 ₴, neither the other card nor the dollars are a row, and the card says that this money stayed on the accounts

#### Scenario: Narrowed flow
- **GIVEN** a card filtered by the subject «Квартира» with rent of 15 000 UAH and repairs of 4 000 UAH
- **WHEN** a member opens the card
- **THEN** «Куди» has «Різниця» 11 000 ₴, and the card says that it is the difference within its filter

#### Scenario: Flow without a price
- **GIVEN** expenses of 3 000 UAH and of 2 units of a custom asset without a price
- **WHEN** a member opens a card in UAH
- **THEN** the flow is of 3 000 ₴, and the 2 units are listed as not counted

#### Scenario: Nothing to draw
- **WHEN** a member opens a card whose period has no income, expenses, trades or money put on deposits or taken from them
- **THEN** the card says so and draws nothing

#### Scenario: One of the reads fails
- **WHEN** reading the totals by category succeeds and reading the placed money fails
- **THEN** the card shows the failure with «Спробувати ще раз» and no flow

#### Scenario: Flow without a currency
- **WHEN** a member opens a card without a currency in a wallet without a reporting one
- **THEN** the card offers to choose a currency

#### Scenario: From a row to the entries
- **GIVEN** a card of «Минулий місяць» filtered by the account «Mono Black»
- **WHEN** a member follows «Їжа» in «Куди», returns and follows «Облігації» and then the deposit «Скарбничка»
- **THEN** «Операції» lists first the entries of every category of «Їжа», then those with any asset of «Облігації», both of the last month and of «Mono Black», and then those of the account «Скарбничка» of the last month

#### Scenario: Flow follows the dashboard
- **GIVEN** a card of «Цей місяць» in the reporting currency
- **WHEN** a member chooses the common period «Минулий рік» and the currency USD
- **THEN** the card names and shows the last year in dollars

### Requirement: Money flow as a diagram
The rows of **Money flow card** SHALL be drawn as a flow diagram: the nodes of «Звідки» on the left, one node of all the money in the middle and the nodes of «Куди» on the right, joined by bands, per the approved mockups
(`design/dashboard-money-flow-card/`). The heights of nodes and bands SHALL be proportional to the amounts on one scale for both sides; a band too thin to see is drawn with a least width. No band SHALL join a row of one side to a row of the other.

Each row SHALL have its name, amount and share beside its node, or, in a narrow card and on a phone, in two lists «Звідки» and «Куди» under the drawing. Where a share does not fit beside the node, it is shown when its row is marked. Income, expenses, assets, deposits and the difference SHALL be told apart not by colour alone: the rows of a kind stand under its heading. Pointing at a band,
a node or a row, tapping it, or focusing the row's link SHALL mark them together. A node and its band open what their row does.

Everything the diagram says SHALL be in the two lists, for a reader that does not see it. The diagram SHALL fit a card of any width and a phone without sideways scrolling, and work in the light and the dark theme; where the rows do not fit the height of the card, the card scrolls.

#### Scenario: Marking a row
- **GIVEN** a card with «Дім» in «Куди»
- **WHEN** a member moves the keyboard focus to «Дім»
- **THEN** its node, its band and its row are marked, and no row of «Звідки» is

#### Scenario: Flow on a phone
- **WHEN** a member opens the dashboard on a phone
- **THEN** the drawing takes the width of the card, both lists with names, amounts and shares stand under it, and nothing scrolls sideways

### Requirement: Setting up a money flow
The editor of «Рух коштів» SHALL offer the filter panel as for other cards with a filter, the grouping «За папками» or «Без папок», 3–10 rows of a kind, one of the wallet's currencies and keeping its own period. A new card has the period
«Цей місяць», folders, 5 rows of a kind and the reporting currency. The editor SHALL say that transfers between own accounts and unsorted entries are not shown, and that a deposit is an account with deposit terms.

Changing the type SHALL keep the filter, the currency and the own period as between other types that have them, and the grouping and the number of rows between «Топ категорій» and «Рух коштів»; `FoldersAndCategories` becomes «За папками». A «Топ категорій» with «Кругова діаграма» takes at most 8 of the rows.

While the filter's categories and folders of categories are all of income, or all of expenses, the editor SHALL say that the other side is not counted, and with any category that assets and deposits are not; the card can still be saved.

#### Scenario: Adding a flow
- **WHEN** a member adds a «Рух коштів» card, chooses «Без папок» and saves the dashboard
- **THEN** the card shows this month by categories, assets and deposits in the reporting currency, also after a reload

#### Scenario: From top categories to a flow
- **GIVEN** the editor of a «Топ категорій» card of «Минулий місяць» in USD with two rings and 4 rows
- **WHEN** a member changes the type to «Рух коштів»
- **THEN** it has the same filter and currency, folders and 4 rows of a kind

#### Scenario: Flow of one side
- **GIVEN** the editor of a «Рух коштів» card
- **WHEN** a member chooses only the category «Продукти» in the filter
- **THEN** the editor says that income, assets and deposits are not counted because of the chosen categories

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
| `TopCategories` | `filter`; `side`: `Expenses` or `Income`; `groupBy`: `Categories`, `Folders` or, only with `view` `Pie`, `FoldersAndCategories`; `limit`: 3–10; `currency`: as of `IncomeExpenses`; `view`: optional, `Bars` or `Pie`, none meaning `Bars`; with `Pie` the `limit` is 3–8 |
| `Entries` | `filter`, whose period is optional; `limit`: 3–20 |
| `Unsorted` | none |
| `UpcomingPayments` | `subjects`, `folders`; `days`: `30`, `90`, `180` or `365`; `limit`: 3–20 |
| `NetWorthTrend` | `accounts`, `folders`; `period`, or `from` and `to`, by the rules of the ledger filter, one of them required; `step`; `currency`; `prices` |
| `IncomeExpensesTrend` | `filter`; `show`: `Both`, `Expenses`, `Income` or `Result`; `step`; `currency` |
| `Allocation` | `accounts`, `folders`; `groupBy`: `Types`, `Accounts`, `Folders` or `Assets`; `currency`: an optional asset id, none meaning the wallet's reporting currency; `prices` |
| `MoneyFlow` | `filter`; `groupBy`: `Folders` or `Categories`; `limit`: 3–10; `currency`: an optional asset id, none meaning the wallet's reporting currency |

In the two types of charts `step` is optional: `day`, `week`, `month`, `quarter` or `year`, none meaning the
one the server picks; `currency` is an optional asset id, none meaning the wallet's reporting currency. `prices` of the
two types of net worth and of `Allocation` is optional: `All` or `Market`, none meaning `All`.

`IncomeExpenses`, `TopCategories`, `Entries`, `NetWorthTrend`, `IncomeExpensesTrend` and `MoneyFlow` also take `ownPeriod`, an optional boolean: whether the
card keeps its own period and step when a member chooses common ones (**Common period and step**); none means `false`.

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

#### Scenario: Two levels in a list
- **WHEN** a member saves a `TopCategories` card with `groupBy` `FoldersAndCategories` and without `view`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.groupBy`, and nothing is stored

#### Scenario: Own period saved
- **WHEN** a member saves a `NetWorthTrend` card with `ownPeriod` true and lists dashboards
- **THEN** the card is returned with `ownPeriod` true

#### Scenario: Cards stored without the setting
- **GIVEN** an `IncomeExpenses` card stored before it had the setting `ownPeriod`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** it is returned without it and shows its own period, as before

#### Scenario: Two levels in a flow
- **WHEN** a member saves a `MoneyFlow` card with `groupBy` `FoldersAndCategories` and `limit` 11
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.groupBy` and `cards[0].content.limit`, and nothing is stored

#### Scenario: Flow saved and listed
- **WHEN** a member saves a `MoneyFlow` card by folders with 5 rows, without a currency, and lists dashboards
- **THEN** it is returned with the same settings and without a currency

### Requirement: Saved ledger filter of a card
A card's `filter` SHALL hold the parameters of the ledger filter (`wallets-ledger-filter`) under
their names and with their rules: `q`, `period`, `from`, `to`, `amountMin` and `amountMax` are
optional; `kind`, `account`, `category`, `asset`, `subject`, `folder` and `tag` are lists that
SHALL be sent, an empty list meaning a dimension that is not set. A missing list SHALL be refused
as required, never read as an empty one. Repeated values are stored once.

The filter of `IncomeExpenses`, `TopCategories`, `IncomeExpensesTrend` and `MoneyFlow` SHALL have a period: `period`, or `from`, or `to`;
without any, `filter.period` is reported as required. The filter of `Entries` MAY have none, which
means all dates. A relative `period` is stored as such and resolved each time the card is
shown, in the wallet's zone.

Violations SHALL be reported with those of the other fields as `ValidationFailed` (Invalid, 400)
under the parameter's path, for example `cards[1].content.filter.amountMax`.

#### Scenario: Relative period stays relative
- **GIVEN** a card with `period` `this-month` saved in November 2026
- **WHEN** a member opens the dashboard on 5 December 2026
- **THEN** the card shows 1–5 December 2026

#### Scenario: Invalid filter
- **WHEN** a member saves a card whose filter has `period` `this-month`, `from` `2026-11-01` and `amountMin` `-5`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.from` and `cards[0].content.filter.amountMin`, and nothing is stored

#### Scenario: Omitted list
- **WHEN** a card is sent with a filter without `account`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.account` as required

#### Scenario: No period
- **WHEN** an `IncomeExpenses` card is sent with a filter without `period`, `from` and `to`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.period` as required

#### Scenario: Entries of all dates
- **WHEN** a member saves an `Entries` card whose filter has only an account
- **THEN** the dashboard is saved, and the card lists the latest entries of that account whatever their date

#### Scenario: Flow without a period
- **WHEN** a `MoneyFlow` card is sent with a filter without `period`, `from` and `to`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.period` as required

### Requirement: Common currency
The same choice SHALL offer a common **currency**: «Як у картках» or one of the wallet's currencies. It SHALL be offered when the wallet has at least two currencies and at least one card has a setting of the currency: «Чиста вартість»,
«Баланси», «Витрати й доходи», «Топ категорій», the two charts, «Розподіл балансу» and «Рух коштів».

A chosen currency SHALL replace the currency of all these cards, those with `ownPeriod` included, as if it were set in the card: sums of each asset on its own become sums in that currency, «Чиста вартість» shows only that currency, and the lines of «Баланси» are valued in it.
The rules of each card for a currency hold: every day or point at its own prices, and what has no price is listed and never counted as zero. Its links to «Аналітика» SHALL open in that currency. «Операції», «Нерозібране» and «Найближчі виплати» keep the
currencies of their amounts.

#### Scenario: Whole dashboard in dollars
- **GIVEN** «Чиста вартість» in UAH, USD and EUR, «Витрати й доходи» of each asset on its own, and a chart in UAH
- **WHEN** a member chooses USD
- **THEN** «Чиста вартість» shows one figure in USD, and the sums and the chart are in USD

#### Scenario: Currency of a card with its own period
- **GIVEN** a «Чиста вартість у часі» card of «12 місяців» in UAH with `ownPeriod`
- **WHEN** a member chooses «Минулий місяць» and USD
- **THEN** the card shows 12 months in USD and is marked as having its own period

#### Scenario: Amounts that keep their currency
- **WHEN** a member chooses USD on a dashboard with «Операції» and «Найближчі виплати»
- **THEN** their amounts do not change, and the choice does not count these cards

#### Scenario: Asset without a price in the common currency
- **GIVEN** a balance of an asset that has no price in EUR
- **WHEN** a member chooses EUR
- **THEN** «Чиста вартість» lists it as «не враховано»

#### Scenario: Wallet with one currency
- **GIVEN** a wallet whose only currency is UAH
- **WHEN** a member opens the choice
- **THEN** the currency is not offered
