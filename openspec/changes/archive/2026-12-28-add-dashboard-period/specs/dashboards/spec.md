## ADDED Requirements

### Requirement: Common period and step
«Головна» SHALL offer, for the open dashboard, a common **period**, «Як у картках», a preset of the ledger filter or «Свій період», and a common **step**, per the approved mockups
(`design/dashboard-period/`): one button in the row of the tabs, before the menu, names what is chosen and opens the choice, which also has the currency (**Common currency**). A card **follows** the choice when it has a period of its own and not `ownPeriod`; an «Операції» card without a period does not. Until something is chosen every card shows its own period and step.

A common period SHALL replace the period of every card that follows; the rest of its filter and settings stay. A common step SHALL replace the step of every chart that follows. With a common period and no
common step such a chart takes the step the server picks; with a common step and no common period it keeps its own period.

Where this specification says the period or the step of a card on «Головна», it is the one the card shows: its figures, its name and dates, its comparison, its states and its links SHALL all use it.

The period SHALL be offered when at least one card follows, the step when at least one chart does; one that is already chosen stays on offer, so that it can be reset. The steps on offer are those that give at most 400 points for the common period, and all
without one or with one open at an end. When a newly chosen period does not allow the chosen step, the step SHALL return to the one the server picks. A chart for which the common step still gives more than 400 points SHALL say that the step of the dashboard is too small for its period, without an offer to set the card up.

The open choice SHALL say for the period, the step and the currency, each once chosen, to how many of the cards it applies. While a period or a step is chosen, a card with `ownPeriod` SHALL be marked as having its own period. «Скинути» SHALL return all three to «Як у картках».

#### Scenario: Nothing chosen
- **GIVEN** «Витрати й доходи» of «Цей місяць» and «Чиста вартість у часі» of «12 місяців»
- **WHEN** a member opens the dashboard
- **THEN** the period is «Як у картках», and each card shows its own period

#### Scenario: Last month on every card
- **GIVEN** the same dashboard with a «Топ категорій» card filtered by «Mono Black»
- **WHEN** a member chooses «Минулий місяць»
- **THEN** all three name «Минулий місяць» with its dates and show its figures, and «Топ категорій» still only those of Mono Black

#### Scenario: Cards without a period
- **GIVEN** a dashboard with «Баланси», «Найближчі виплати» and «Витрати й доходи»
- **WHEN** a member chooses «Минулий місяць»
- **THEN** «Баланси» and «Найближчі виплати» do not change

#### Scenario: Entries of all dates stay
- **GIVEN** an «Операції» card without a period and one of «Цей місяць»
- **WHEN** a member chooses «Минулий місяць»
- **THEN** the first still lists the latest entries «За весь час», and the second those of the last month

#### Scenario: Card with its own period
- **GIVEN** a «Чиста вартість у часі» card of «12 місяців» by months with `ownPeriod`
- **WHEN** a member chooses «Минулий місяць» and the step «Дні»
- **THEN** the card still shows 12 months by months and is marked as having its own period

#### Scenario: Which cards follow
- **GIVEN** 7 cards, of which 5 have a period and one of these has `ownPeriod`
- **WHEN** a member chooses «Цей рік»
- **THEN** the open choice says that the period applies to 4 of 7 cards

#### Scenario: Period without a step
- **GIVEN** a «Витрати й доходи в часі» card of «12 місяців» with the step `month`
- **WHEN** a member chooses only the period «Минулий місяць»
- **THEN** the card draws the last month by days

#### Scenario: Step without a period
- **GIVEN** two charts of «12 місяців» and of «Цей рік»
- **WHEN** a member chooses only the step «Квартали»
- **THEN** both keep their periods and are drawn by quarters

#### Scenario: Step that no longer fits
- **GIVEN** the common period «Минулий місяць» and the step «Дні»
- **WHEN** a member changes the period to 1 January 2024 – 31 December 2026
- **THEN** the step is «Автоматично», and «Дні» is not offered

#### Scenario: Step of the dashboard too small
- **GIVEN** a chart from 1 January 2024 without an end
- **WHEN** a member chooses only the step «Дні»
- **THEN** the chart says that the step of the dashboard is too small for its period, and the other charts are drawn by days

#### Scenario: Dashboard without periods
- **GIVEN** a dashboard with only «Чиста вартість» and «Баланси», and one with only «Нерозібране»
- **WHEN** a member opens each
- **THEN** the first offers only the currency, and the second has no button

#### Scenario: From a card to the entries
- **GIVEN** a «Топ категорій» card of «Цей місяць» and the common period «Минулий місяць»
- **WHEN** a member follows the row «Кафе»
- **THEN** «Операції» lists the entries of «Кафе» of the last month, with the same sum as the row

#### Scenario: Last following card stops following
- **GIVEN** the common period «Минулий місяць» and a dashboard with one chart
- **WHEN** a member sets the chart to keep its own period
- **THEN** the button still names «Минулий місяць», and the choice says 0 of 1 cards and can be reset

### Requirement: Common currency
The same choice SHALL offer a common **currency**: «Як у картках» or one of the wallet's currencies. It SHALL be offered when the wallet has at least two currencies and at least one card has a setting of the currency: «Чиста вартість»,
«Баланси», «Витрати й доходи», «Топ категорій», the two charts and «Розподіл балансу».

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

### Requirement: Common period in the address
The common period, step and currency SHALL be kept only in the address of the dashboard, as `period`, or `from` and `to`, `step` and `in`, with the values of the ledger filter and of «Аналітика». They SHALL NOT be stored, change the
dashboard or its version, or be seen by other members. A value that is not valid, or a currency that is not offered in the wallet, SHALL be dropped from the address. Opening another dashboard, also by changing the wallet, starts with «Як у картках».

#### Scenario: Reload and another tab
- **GIVEN** a member chose «Минулий місяць» and «Тижні» on «Огляд»
- **WHEN** they reload the page, and then open the tab «Інвестиції»
- **THEN** «Огляд» still shows the last month by weeks, and «Інвестиції» the periods of its cards

#### Scenario: Another wallet
- **GIVEN** a member of two wallets chose «Минулий місяць» on `/home`
- **WHEN** they change the wallet
- **THEN** the main dashboard of the other wallet shows the periods of its cards

#### Scenario: Another member
- **WHEN** a member chooses «Цей рік» and another member opens the same dashboard
- **THEN** the other one sees the periods of the cards, and the version of the dashboard is the same

#### Scenario: Invalid choice in the address
- **WHEN** a member opens a dashboard with `?period=next-decade&step=week`
- **THEN** `period` is dropped from the address, and the charts are drawn by weeks over their own periods

#### Scenario: Currency of another wallet in the address
- **WHEN** a member of W opens a dashboard with `in` naming a custom asset of wallet X
- **THEN** `in` is dropped from the address, and the cards show their own currencies

### Requirement: Own period of a card
The editor of a card with a period SHALL offer to keep its own period and step; it is off in a new card, and for «Операції» it is offered once a period is chosen. Changing the type keeps it between types with a period. The edit mode, the editor and its preview SHALL show every card with its own period, step and currency, without the
common choice, which applies again after saving or cancelling.

#### Scenario: Setting up a card to keep its period
- **GIVEN** a «Чиста вартість у часі» card of «12 місяців»
- **WHEN** a member turns on keeping its own period, saves the dashboard and chooses «Минулий місяць»
- **THEN** the card shows 12 months, also after a reload, and the other cards the last month

#### Scenario: Editing while a period is chosen
- **GIVEN** the common period «Минулий місяць» and a card of «Цей рік»
- **WHEN** a member opens the edit mode, changes the title of the card and saves
- **THEN** the card is stored with «Цей рік», and the dashboard shows the last month again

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

In the two types of charts `step` is optional: `day`, `week`, `month`, `quarter` or `year`, none meaning the
one the server picks; `currency` is an optional asset id, none meaning the wallet's reporting currency. `prices` of the
two types of net worth and of `Allocation` is optional: `All` or `Market`, none meaning `All`.

`IncomeExpenses`, `TopCategories`, `Entries`, `NetWorthTrend` and `IncomeExpensesTrend` also take `ownPeriod`, an optional boolean: whether the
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
