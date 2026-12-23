## MODIFIED Requirements

### Requirement: Card types
`content` SHALL be one of the types below, told apart by its field `type`. An unknown `type` is a
malformed body (`InvalidRequest`, 400).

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
| `IncomeExpensesTrend` | `filter`; `show`: `Both`, `Expenses` or `Income`; `step`; `currency` |

In the two types of charts `step` is optional: `day`, `week`, `month`, `quarter` or `year`, none meaning the
one the server picks; `currency` is an optional asset id, none meaning the wallet's reporting currency. `prices` of the
two types of net worth is optional: `All` or `Market`, none meaning `All`.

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

### Requirement: Card editor
Adding or setting up a card SHALL open an editor with the card's type, the settings of that type,
an optional title, the width and height, and a live preview that shows the wallet's real data as the
card would. Accounts and folders are chosen in the same tree as in the ledger filter, retired
accounts included, with its search field right above it; currencies among the wallet's currencies. Without a title the card is named by
its type.

For a card with a filter the editor SHALL offer the filter panel of `wallets-ledger-filter` with
all its dimensions. A new card of sums has the period «Цей місяць», compares with the previous period,
ranks 5 expense categories and is in the reporting currency when the wallet has one. A new chart has the period «12 місяців», the step
«Автоматично», the reporting currency, and shows both income and expenses. Removing the period or choosing «Скинути» returns to
the period a new card of the type has. A
new «Операції» card has an empty filter and 5 rows; its period can be removed, and «Скинути» empties
the filter.

For «Найближчі виплати» the editor SHALL offer the tree of the wallet's deposits and holdings with
their folders, and those chosen before that are neither any more; a new card covers all of them, 90
days ahead, with 5 rows. «Нерозібране» has no settings besides the title and the size.

For «Топ категорій» the editor SHALL offer the view «Список» or «Кругова діаграма»; a new card is «Список». With «Кругова діаграма»
it offers 3–8 rows, and a card that had more takes 8; a new card whose size the member did not choose becomes 6 columns wide.

A card of sums SHALL offer the wallet's currencies and «Кожна окремо»; a chart the wallet's currencies and the
steps that give at most 400 points for its period, the chosen one always among them. «Чиста вартість у часі» offers only the period
and the accounts with their folders. «Чиста вартість» and «Чиста вартість у часі» SHALL offer «Усі ціни» or «Ринкові ціни»; a new card has «Усі ціни».

Changing the type SHALL keep the title, the size and what the types share: the whole filter
between two types with a filter, otherwise the chosen accounts and folders of accounts, those that
no longer exist included. Types with a period share it, the two charts their step, cards of sums and charts their currency, and the two of net worth their prices. A period
that the member did not choose becomes the one a new card of the new type has, and so does a missing one when the new type requires it.
Settings the new type does not have SHALL be kept until the editor closes, so that returning to the
former type shows them again. A new card takes the usual size of its type until a member chooses a width or
height.

Values of the filter that no longer exist SHALL be named in the editor and can be removed one by
one. A saved filter that cannot be read any more SHALL be said to be replaced by the period of a new card before the card is
saved. The card SHALL NOT be saved while a date or an amount range of the filter is not valid.

#### Scenario: Adding a card
- **GIVEN** «Огляд» in edit mode
- **WHEN** a member adds «Чиста вартість» of the folder «Банки» in UAH and USD
- **THEN** the preview shows both totals while choosing, and the card is the last one on the dashboard after «Готово»

#### Scenario: Adding a card with a filter
- **GIVEN** «Огляд» in edit mode
- **WHEN** a member adds «Топ категорій», picks «Минулий місяць» and the account «Mono Black»
- **THEN** the preview ranks the expenses of the last month from Mono Black, and after «Готово», «Зберегти» and a reload the card shows the same

#### Scenario: Changing the type
- **GIVEN** the editor of a «Витрати й доходи» card filtered by «Минулий місяць» and the account «Mono Black»
- **WHEN** a member changes the type to «Топ категорій», and then to «Баланси»
- **THEN** «Топ категорій» keeps the month and the account, and «Баланси» shows Mono Black

#### Scenario: Repairing a filter
- **GIVEN** a «Витрати й доходи» card filtered by the folders «MonoBank» and «Старі картки», which was deleted
- **WHEN** a member opens its editor and removes the missing folder
- **THEN** the preview shows the sums of «MonoBank» for the same period

#### Scenario: Range that is not valid
- **GIVEN** the editor of a card with «Свій період» from 2026-12-10
- **WHEN** a member enters 2026-12-01 as the end and presses «Готово»
- **THEN** the editor stays open with the error and the card does not change

#### Scenario: Through a type without settings
- **GIVEN** the editor of an «Операції» card filtered by the account «Mono Black»
- **WHEN** a member changes the type to «Нерозібране», and then to «Витрати й доходи»
- **THEN** the filter has the account «Mono Black» and the period «Цей місяць»

#### Scenario: Adding a chart
- **GIVEN** «Огляд» in edit mode and the reporting currency UAH
- **WHEN** a member adds «Чиста вартість у часі» and picks the folder «Банки»
- **THEN** the preview draws the last 12 months of «Банки» by months in UAH, and after «Готово», «Зберегти» and a reload the card shows the same

#### Scenario: From sums to a chart
- **GIVEN** the editor of a new «Витрати й доходи» card where only the category «Кафе» was chosen
- **WHEN** a member changes the type to «Витрати й доходи в часі»
- **THEN** the chart is of «Кафе» over the last 12 months, not of this month

#### Scenario: Search above the tree
- **GIVEN** a wallet with enough accounts for the tree to have a search field
- **WHEN** a member adds a card of accounts
- **THEN** the tree follows the search field without an empty space between them

#### Scenario: From a list to a ring
- **GIVEN** the editor of a «Топ категорій» card by folders with 10 rows
- **WHEN** a member chooses «Кругова діаграма», then «Готово» and «Зберегти», and reloads the page
- **THEN** the card shows the ring of the same folders, period and filter with at most 8 of them and «Решта»

#### Scenario: Price source kept between types
- **GIVEN** the editor of a «Чиста вартість» card with «Ринкові ціни»
- **WHEN** a member changes the type to «Чиста вартість у часі»
- **THEN** the chart is by market prices

### Requirement: Net worth card
«Чиста вартість» SHALL show, for each chosen currency in the chosen order, the sum of the valuation
(`GET /api/valuation`) of the card's accounts now, by the prices of the card; the first currency is the main figure. What has
no price is listed beside the figures and is never counted as zero; what lacks a price in only some
of the currencies is listed with the sums that miss it. A card by market prices SHALL say so, and name the assets of its accounts valued by own
prices as «За власними цінами». With no currency chosen and no
reporting currency, the card SHALL offer to choose one in «Налаштування».

#### Scenario: Net worth in three currencies
- **GIVEN** a `NetWorth` card in UAH, USD and EUR without accounts
- **WHEN** a member opens the dashboard
- **THEN** it shows the wallet's net worth in each of them, the same figures as `GET /api/valuation` gives

#### Scenario: Only some accounts
- **GIVEN** a card of the folder «Банки», where «Mono Black» is worth 4 000 UAH and «Privat» 1 000 UAH, and an account outside it worth 9 000 UAH
- **WHEN** a member opens the dashboard
- **THEN** the card shows 5 000 ₴

#### Scenario: Unpriced asset
- **GIVEN** an account of the card holds 1 «Квартира» without a price
- **WHEN** a member opens the dashboard
- **THEN** the card lists 1 «Квартира» as not counted

#### Scenario: Priced in one of the currencies
- **GIVEN** a card in UAH and EUR, an account of it with 100 $, and a price of USD in UAH but none that leads to EUR
- **WHEN** a member opens the dashboard
- **THEN** the sum in UAH counts the 100 $, and the card lists them as missing from the sum in €

#### Scenario: Own prices of a figure
- **GIVEN** a card with «Ринкові ціни» of a brokerage account with a fund that has market prices and a bond that has only own ones
- **WHEN** a member opens the dashboard
- **THEN** the sum counts both, and «За власними цінами» names the bond alone

### Requirement: Net worth over time card
«Чиста вартість у часі» SHALL draw the answer of `GET /api/analytics/net-worth` for the card's accounts, period,
step, currency and prices as the line of **Charts** (`wallets-analytics`). Above the line are the last value and its change since the
opening one, by the rules of the tab «Чиста вартість» in «Аналітика». What has no price at the last point SHALL be listed as
«не враховано» with its date; a marked point that lacks something SHALL say in the readout that not everything is counted. A card by market prices SHALL say so and name the assets valued by own prices at the
last point as «За власними цінами», and a marked point that has such assets SHALL say so in the readout; its link to «Аналітика» SHALL open the same line.

#### Scenario: A year of net worth
- **GIVEN** the net worth was 200 000 UAH at the end of 2025 and is 250 000 UAH now, and a card with the period «Цей рік»
- **WHEN** a member opens the dashboard
- **THEN** it shows 250 000 ₴, +50 000 ₴ and +25 % since 31.12.2025, and the line by months

#### Scenario: The same as the figure beside it
- **GIVEN** a «Чиста вартість» and a «Чиста вартість у часі» card of the same accounts in UAH with the same prices, «Усі ціни» or «Ринкові ціни»
- **WHEN** a member opens the dashboard
- **THEN** the figure of the first equals the last value of the second

#### Scenario: Chosen folder of a chart was deleted
- **GIVEN** a «Чиста вартість у часі» card of only the folder «Старі картки», which was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that its accounts no longer exist and draws no line

#### Scenario: Line by market prices
- **GIVEN** a card with «Ринкові ціни» of a fund with daily market prices, a part of which was bought today above the market price
- **WHEN** a member opens the dashboard and follows the link of the card
- **THEN** the last value is by the market price, and «Чиста вартість» in «Аналітика» shows the same line with «Ринкові ціни» chosen
