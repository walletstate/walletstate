## ADDED Requirements

### Requirement: Ratio card
«Співвідношення» SHALL show one sum of the card's period, the **first** (`part`), as a percentage of another, the **second** (`whole`), in one currency (the card's or the reporting one). A sum is the income, the expenses or the result (income minus expenses) of
`GET /api/analytics/categories` with its own filter, the card's period and the currency as `in`, with the signs of «Аналітика». The card SHALL name its period as a card with a filter does.

Beside the percentage the card SHALL show both sums with their amounts, the second marked with «від», so that it is clear what is divided by what. A sum goes by its `name`, else by «Доходи», «Витрати» or «Результат», and says by what its filter is narrowed.

The percentage SHALL be in whole percent, «<1 %» for a smaller one above zero. One that rounds to 100 % or to the goal without being equal to it is shown with «<» or «>» before it. A percentage above 100 % is shown as it is.

The card SHALL NOT show a percentage, and SHALL say why beside the sums, when the second sum is zero or below, when the first is below zero, or when a sum has only amounts without a price. When there is nothing in either sum the card says that the period has no income or expenses.

With `withoutPartSubjects`, when the first sum is a result narrowed by subjects or folders of subjects and the second is expenses not narrowed by either, the second SHALL leave out the expenses recorded on these subjects, and the card SHALL say so with their
amount. In any other card the setting has no effect.

What has no price SHALL be listed as «не враховано», the two sums told apart, and never counted as zero; the percentage is then marked as not counting everything. Without a chosen and a reporting currency the card SHALL offer to choose one. When the
filter of either sum can match nothing because of what no longer exists, the card SHALL say so as other cards with a filter do. When either read fails, the card shows the failure.

Each sum SHALL link to «Аналітика» with its filter, the card's period and currency, without a comparison. A preview has no links.

#### Scenario: Expenses of income
- **GIVEN** income of 50 000 UAH and expenses of 41 000 UAH in the period
- **WHEN** a member opens a card of `Expenses` to `Income`
- **THEN** it shows 82 %, «Витрати» 41 000 ₴ and, marked with «від», «Доходи» 50 000 ₴

#### Scenario: Mandatory expenses covered by net passive income
- **GIVEN** the folder of subjects «Інвестиції» with income of 6 000 UAH and expenses of 1 000 UAH, and 20 000 UAH spent in the folder of categories «Обов'язкові»
- **WHEN** a member opens a card of `Result` of «Інвестиції», named «Пасивний дохід», to `Expenses` of «Обов'язкові»
- **THEN** it shows 25 %, «Пасивний дохід» 5 000 ₴ and «Витрати» 20 000 ₴ narrowed by «Обов'язкові»

#### Scenario: Own expenses left out
- **GIVEN** the subject «Фонд Оренда» with income of 10 000 UAH and a tax of 1 800 UAH on it, and other expenses of 20 000 UAH
- **WHEN** a member opens a card of `Result` of «Фонд Оренда» to `Expenses` with `withoutPartSubjects`
- **THEN** it shows 41 %, 8 200 ₴ and 20 000 ₴, and says that 1 800 ₴ of expenses of these subjects are left out

#### Scenario: Own expenses counted
- **GIVEN** the same sums
- **WHEN** a member opens the card without `withoutPartSubjects`
- **THEN** it shows 38 %, 8 200 ₴ and 21 800 ₴

#### Scenario: More than the whole
- **GIVEN** expenses of 67 000 UAH and income of 50 000 UAH
- **WHEN** a member opens a card of `Expenses` to `Income`
- **THEN** it shows 134 %

#### Scenario: Net income below zero
- **GIVEN** the subject «Квартира» with rent of 15 000 UAH and repairs of 22 000 UAH, and other expenses of 20 000 UAH
- **WHEN** a member opens a card of `Result` of «Квартира» to `Expenses`
- **THEN** it shows no percentage, −7 000 ₴ as the first sum, and says that the first sum is below zero

#### Scenario: Nothing to divide by
- **GIVEN** expenses of 3 000 UAH and no income in the period
- **WHEN** a member opens a card of `Expenses` to `Income`
- **THEN** it shows no percentage, both sums, and says that there is no income to compare with

#### Scenario: Nothing earned yet
- **GIVEN** expenses of 3 000 UAH and nothing on the subjects of the first sum
- **WHEN** a member opens a card of `Result` of these subjects to `Expenses`
- **THEN** it shows 0 %

#### Scenario: Almost all
- **GIVEN** a first sum of 9 960 UAH and a second of 10 000 UAH
- **WHEN** a member opens the card
- **THEN** it shows «<100 %»

#### Scenario: Sum without a price
- **GIVEN** expenses of 3 000 UAH and of 2 units of a custom asset without a price, and income of 10 000 UAH
- **WHEN** a member opens a card of `Expenses` to `Income` in UAH
- **THEN** it shows 30 % marked as not counting everything, and lists the 2 units as not counted in the expenses

#### Scenario: Only without a price
- **GIVEN** expenses of 3 000 UAH and income of only 2 units of a custom asset without a price
- **WHEN** a member opens a card of `Expenses` to `Income` in UAH
- **THEN** it shows no percentage and lists the 2 units as not counted in the income

#### Scenario: No sums at all
- **WHEN** a member opens a card whose period has nothing in either sum
- **THEN** the card says that there are no income or expenses in the period

#### Scenario: Subjects that no longer exist
- **GIVEN** a card whose first sum is narrowed only by a folder of subjects that was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that a part of its filter no longer exists, offers to set it up and shows no percentage

#### Scenario: Ratio without a currency
- **WHEN** a member opens a card without a currency in a wallet without a reporting one
- **THEN** the card offers to choose a currency

#### Scenario: One of the sums fails
- **WHEN** reading the first sum succeeds and reading the second fails
- **THEN** the card shows the failure with «Спробувати ще раз» and no percentage

#### Scenario: From a sum to the analytics
- **GIVEN** a card of «Минулий місяць» whose second sum is the expenses of «Обов'язкові»
- **WHEN** a member follows the second sum
- **THEN** «Аналітика» opens with the last month, «Обов'язкові» and the card's currency, and its expenses are the same sum

#### Scenario: Ratio follows the dashboard
- **GIVEN** a card of «12 місяців» in the reporting currency
- **WHEN** a member chooses the common period «Минулий рік» and the currency USD
- **THEN** both sums and the percentage are of the last year in dollars

### Requirement: Goal of a ratio
A card with a `goal` SHALL name it, «не більше» or «не менше» with its percentage, and say in words whether it is met, comparing the exact percentage: `AtMost` is met at the goal or below, `AtLeast` at the goal or above. The state SHALL NOT be told by colour
alone. Without a goal the card SHALL NOT suggest whether the percentage is good or bad. When there is no percentage, the goal is named without a state.

#### Scenario: Goal not to exceed
- **GIVEN** expenses of 82 % of the income and the goal «не більше 80 %»
- **WHEN** a member opens the card
- **THEN** it says that the goal is at most 80 % and is not met

#### Scenario: Goal to reach
- **GIVEN** a coverage of 82 % and the goal «не менше 80 %»
- **WHEN** a member opens the card
- **THEN** it says that the goal is at least 80 % and is met

#### Scenario: Without a goal
- **WHEN** a member opens a card of 134 % without a goal
- **THEN** the meter has the same neutral colour as at 50 %, and nothing is said about a goal

### Requirement: Ratio as a meter
The percentage SHALL be drawn as a meter from 0 to the largest of 100 %, the percentage and the goal, per the approved mockups (`design/dashboard-ratio-card/`), with a mark at the goal and, when the meter goes beyond 100 %, at 100 %. Without a percentage it is empty.

Everything the meter says SHALL be text, for a reader that does not see it. The card SHALL fit any width and a phone without sideways scrolling, and work in the light and the dark theme. In a card too small for all of it the percentage and the sums SHALL stay, before the drawing.

#### Scenario: Meter above a hundred
- **WHEN** a member opens a card of 134 % without a goal
- **THEN** the meter is full and has a mark of 100 % at about three quarters

#### Scenario: Ratio on a phone
- **WHEN** a member opens the dashboard on a phone
- **THEN** the meter, the percentage and both sums with their names fit the width of the card

### Requirement: Setting up a ratio
The editor of «Співвідношення» SHALL offer the two ready sets, the period, for each sum what it counts, its name and the filter panel without the period, the goal, one of the wallet's currencies and keeping the card's own period. A new card is «Витрати від доходів» of
«12 місяців» in the reporting currency, without a goal. The editor SHALL say that unsorted entries are in neither sum.

Choosing «Витрати від доходів» SHALL set the expenses to the income, and «Покриття витрат доходом» the result, named «Чистий дохід», to the expenses without the expenses of the first sum's subjects. Either empties both filters and names the card unless it has a title the member wrote. After the
second, until subjects are chosen, the editor SHALL say that the result of the whole wallet is counted and offer to choose the subjects of the income. A set is only a start: everything can be changed after it.

Leaving out the expenses of the first sum's subjects SHALL be offered only where it has an effect. While the categories of a filter are all of the side its sum does not count, or a result has those of one side only, the editor SHALL say so; the card can still be saved.

Changing the type SHALL keep the period, the currency and the own period as between other types that have them, and the rest of the filter as that of both sums; a type with one filter takes that of the first sum.

#### Scenario: Expenses of income from the ready set
- **WHEN** a member adds a «Співвідношення» card and saves the dashboard without changing anything
- **THEN** the card «Витрати від доходів» shows the expenses of 12 months as a percentage of the income in the reporting currency

#### Scenario: Coverage from the ready set
- **WHEN** a member adds a card, chooses «Покриття витрат доходом», the folder of subjects «Інвестиції» for the first sum and the folder «Обов'язкові» for the second, sets the goal «не менше 50 %» and saves the dashboard
- **THEN** the card shows how much of these expenses the net income of «Інвестиції» covers, also after a reload

#### Scenario: Changing a set-up card
- **GIVEN** the editor of a card with the title «Моя ціль», written by the member
- **WHEN** the member chooses the other ready set
- **THEN** both sums are those of the set, and the title is still «Моя ціль»

#### Scenario: From income and expenses to a ratio
- **GIVEN** the editor of a «Витрати й доходи» card of «Минулий місяць» filtered by the account «Mono Black» in USD
- **WHEN** a member changes the type to «Співвідношення»
- **THEN** it has the same period and currency, and both sums are filtered by «Mono Black»

#### Scenario: Coverage of one side
- **GIVEN** the editor of a card whose first sum is a result
- **WHEN** a member chooses only the category «Дивіденди» in its filter
- **THEN** the editor says that expenses are not counted in this sum because of the chosen categories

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
| `Ratio` | `part` and `whole`, each with `show`, `filter` and an optional `name` of 1–64 characters after trimming; `show` of `part`: `Income`, `Expenses` or `Result`, of `whole`: `Income` or `Expenses`; `withoutPartSubjects`: an optional boolean, none meaning `false`; `goal`: optional, with `kind` `AtMost` or `AtLeast` and `percent`, a whole number 1–1000; `period`, or `from` and `to`, as of `NetWorthTrend`; `currency`: as of `MoneyFlow` |

In the two types of charts `step` is optional: `day`, `week`, `month`, `quarter` or `year`, none meaning the
one the server picks; `currency` is an optional asset id, none meaning the wallet's reporting currency. `prices` of the
two types of net worth and of `Allocation` is optional: `All` or `Market`, none meaning `All`.

`IncomeExpenses`, `TopCategories`, `Entries`, `NetWorthTrend`, `IncomeExpensesTrend`, `MoneyFlow` and `Ratio` also take `ownPeriod`, an optional boolean: whether the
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

#### Scenario: Ratio saved and listed
- **WHEN** a member saves a `Ratio` card of `last-12-months` with `part` `Result` of a subject named «Пасивний дохід», `whole` `Expenses`, `withoutPartSubjects` true and the goal `AtLeast` 50, and lists dashboards
- **THEN** it is returned with the same settings and without a currency

#### Scenario: Goal out of range
- **WHEN** a member saves a `Ratio` card with a goal of 0 percent and a `whole` named with 65 characters
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.goal.percent` and `cards[0].content.whole.name`, and nothing is stored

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

The filters of `Ratio` SHALL have no period: the card has one for both, by the same rules, required in `period` of the card. A `period`, `from` or `to` in one of its filters is refused as conflicting with it.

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

#### Scenario: Ratio without a period
- **WHEN** a `Ratio` card is sent without `period`, `from` and `to`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.period` as required

#### Scenario: Period inside a sum
- **WHEN** a `Ratio` card of `this-year` is sent whose `part.filter` has `period` `this-month` and whose `whole.filter` has `amountMin` `-5`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.part.filter.period` and `cards[0].content.whole.filter.amountMin`, and nothing is stored

### Requirement: Common currency
The same choice SHALL offer a common **currency**: «Як у картках» or one of the wallet's currencies. It SHALL be offered when the wallet has at least two currencies and at least one card has a setting of the currency: «Чиста вартість»,
«Баланси», «Витрати й доходи», «Топ категорій», the two charts, «Розподіл балансу», «Рух коштів» and «Співвідношення».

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
