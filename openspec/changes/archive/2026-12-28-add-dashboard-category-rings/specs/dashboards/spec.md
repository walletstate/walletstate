## ADDED Requirements

### Requirement: Folders with their categories
With `groupBy` `FoldersAndCategories` «Топ категорій» SHALL split the expenses or the income (`side`) of the card's filter, for each asset on its own, into **groups** and the categories of each. A group is a
top-level folder with every category in it and in its sub-folders, or a category outside folders, which has no categories of its own.

A category with a sum above zero is a **sector**. A group's amount SHALL be the sum of its sectors, and a **share**, of a group and of a category alike, its part of all sectors of the asset, in whole percent («<1 %» for a
smaller one). Groups, and categories in a group, are ordered by amount, largest first; equal sums keep the wallet's order. A category with a sum below zero (refunds above spending) SHALL NOT be a sector: it is
named under the split with its folder and sum, without a share, together with the sum of all sectors. The total SHALL be the sectors less what is below zero, the same as with the other groupings.

At most `limit` groups are shown and the others as one row «Решта» with their number, sum and share. In a group a category is shown when it is among its five largest and its share is at least 2 %, and the largest always; the
others are one row «Решта» of the group with their number, except that a single one is shown itself. A retired category is marked «архів». What has no price in the card's `currency` SHALL be listed as «не враховано».

A category SHALL link to its entries and a folder to those of its categories, with the filter and the period of the card, a folder of more than 50 categories excepted; «Решта» has no link. A preview has no links.

#### Scenario: Folders and their categories
- **GIVEN** this month Продукти 5 000 UAH and Кафе 1 000 UAH in the folder «Їжа», Оренда 3 000 UAH in «Дім», and Таксі 1 000 UAH outside folders
- **WHEN** a member opens a card with `groupBy` `FoldersAndCategories`
- **THEN** it shows «Їжа» 6 000 ₴ 60 % with Продукти 50 % and Кафе 10 %, «Дім» 30 % with Оренда, Таксі 10 % without categories, and the total 10 000 ₴

#### Scenario: Sub-folders
- **GIVEN** the folder «Машина» with the category Пальне and the sub-folder «Сервіс» with the category Шини, both with expenses
- **WHEN** a member opens the card
- **THEN** «Машина» is one group with Пальне and Шини, and «Сервіс» is not shown

#### Scenario: Small categories of a folder
- **GIVEN** Оренда 9 000 UAH in «Дім», and in «Їжа» Продукти 800 UAH, Кафе 150 UAH and Доставка 50 UAH
- **WHEN** a member opens the card
- **THEN** «Їжа» 10 % has Продукти 8 % and «Решта» with 2 categories and 2 %

#### Scenario: More folders than the limit
- **GIVEN** expenses in ten folders and a card with `limit` 8
- **WHEN** a member opens the card
- **THEN** it shows the eight largest with their categories and «Решта» with the number 2, and all shares are of the ten together

#### Scenario: Refund in a folder
- **GIVEN** in «Речі» Техніка 2 000 UAH and Одяг −500 UAH, and in «Їжа» Продукти 2 000 UAH
- **WHEN** a member opens the card
- **THEN** «Речі» and «Їжа» have 2 000 ₴ and 50 % each, «Речі · Одяг» is named with −500 ₴ and without a share, the sum of the sectors is 4 000 ₴ and the total 3 500 ₴

#### Scenario: Only refunds in the rings
- **GIVEN** the only sum of the period is Одяг −500 UAH
- **WHEN** a member opens the card
- **THEN** no ring is drawn, and the card shows the total −500 ₴ and names Одяг

#### Scenario: The same total as by folders
- **GIVEN** two cards of the same filter, side and currency, one with `Folders` and one with `FoldersAndCategories`
- **WHEN** a member opens the dashboard
- **THEN** both show the same total

#### Scenario: Two assets in rings
- **GIVEN** a card without a currency, and expenses in UAH and in EUR
- **WHEN** a member opens the card
- **THEN** UAH and EUR each have their own two rings, total and shares

#### Scenario: Income on two levels
- **GIVEN** a card with `side` `Income` and income in two categories of the folder «Інвестиції»
- **WHEN** a member opens the card
- **THEN** «Інвестиції» is a group with the two categories

#### Scenario: From the legend of the rings
- **GIVEN** a card of «Минулий місяць» filtered by the account «Mono Black»
- **WHEN** a member follows «Їжа», returns and follows Кафе
- **THEN** «Операції» lists first the entries of every category of «Їжа», then those of Кафе, both of the last month and of «Mono Black»

### Requirement: Folders with their categories as rings
The split of **Folders with their categories** SHALL be drawn as two rings by the rules of **Allocation as rings**: the groups inside and their categories outside with the same edges, shades of the colour of the group, the exact
total above the rings and a short one in the middle, the rows beside or under them as the legend on two levels, the marking of both, any width, a phone and the dark theme, per the approved mockups
(`design/dashboard-category-rings/`). A category outside folders is one sector on both rings and one row.

#### Scenario: Marking a folder
- **GIVEN** a card where «Їжа» has 60 % in two categories
- **WHEN** a member moves the keyboard focus to the row «Їжа»
- **THEN** its inner sector and both outer ones are marked, and 60 % and «Їжа» are shown

#### Scenario: Marking a category
- **WHEN** a member points at the outer sector Кафе
- **THEN** it, its row and the inner sector «Їжа» are marked, and 10 % and Кафе are shown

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
it offers 3–8 rows, and a card that had more takes 8; a new card whose size the member did not choose becomes 6 columns wide, and 5 rows high with «За папками й категоріями». Only with «Кругова діаграма» it offers the grouping «За папками й категоріями»;
choosing «Список» then takes «За папками».

A card of sums SHALL offer the wallet's currencies and «Кожна окремо»; a chart the wallet's currencies and the
steps that give at most 400 points for its period, the chosen one always among them. «Чиста вартість у часі» offers only the period
and the accounts with their folders. «Чиста вартість», «Чиста вартість у часі» and «Розподіл балансу» SHALL offer «Усі ціни» or «Ринкові ціни»; a new card has «Усі ціни».

For «Розподіл балансу» the editor SHALL offer the split «За типами активів», «За рахунками», «За папками» or «Лише активи», the accounts with their folders and one of the
wallet's currencies; a new card is by types, of all accounts and in the reporting currency.

Changing the type SHALL keep the title, the size and what the types share: the whole filter
between two types with a filter, otherwise the chosen accounts and folders of accounts, those that
no longer exist included. Types with a period share it, the two charts their step, cards of sums, charts and «Розподіл балансу» their currency, and the two of net worth and «Розподіл балансу» their prices. «Чиста вартість» shares
its first currency with «Розподіл балансу». A period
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

#### Scenario: Adding an allocation
- **GIVEN** «Огляд» in edit mode
- **WHEN** a member adds «Розподіл балансу» «За рахунками» of the folder «Банки»
- **THEN** the preview shows the accounts of «Банки» with their assets, and after «Готово», «Зберегти» and a reload the card shows the same

#### Scenario: From net worth to allocation
- **GIVEN** the editor of a «Чиста вартість» card of the folder «Банки» in USD and EUR with «Ринкові ціни»
- **WHEN** a member changes the type to «Розподіл балансу»
- **THEN** it splits «Банки» in USD by market prices, and on returning to «Чиста вартість» both currencies are there

#### Scenario: From one ring to two
- **GIVEN** the editor of a «Топ категорій» card with «Кругова діаграма» «За папками» and the period «Минулий місяць»
- **WHEN** a member chooses «За папками й категоріями», then «Готово» and «Зберегти», and reloads the page
- **THEN** the card shows the same folders of the last month in the inner ring and their categories in the outer one

#### Scenario: Two levels only as a ring
- **GIVEN** the editor of a «Топ категорій» card with «За папками й категоріями»
- **WHEN** a member chooses «Список»
- **THEN** the preview lists the folders, «За папками» is chosen, and «За папками й категоріями» is not offered

### Requirement: Top categories card
«Топ категорій» SHALL rank the expense or the income categories (`side`) of the card's filter by
their sum of the period, for each asset on its own, largest first; equal sums keep the wallet's
order of categories. With `groupBy` `Folders` a row is a top-level folder with everything in it, or a
category outside folders. At most `limit` rows are shown per asset, and the rest as one row
«Решта» with their number, sum and share.

A row's share SHALL be its part of the **sum of the positive rows** of that asset, in whole percent («<1 %»
for a smaller one). A row whose sum is negative (refunds above spending) is not ranked and has no
share; the card names it and its sum apart. The asset's heading shows the total of all its rows,
the negative ones included, as «Аналітика» does. Rows with a sum of zero are left out. A retired
category is marked «архів».

The rows are a list with bars, or with `view` `Pie` a ring (**Top categories as a ring**). `FoldersAndCategories` ranks as **Folders with their categories** says.

With a `currency` the sums SHALL be those of the query with `in`: one ranking in that currency, whose total and shares cover only
what has a price. What has none SHALL be listed per asset as «не враховано».

#### Scenario: Top of expenses
- **GIVEN** this month Продукти 5 000 UAH, Житло 3 000 UAH, Кафе 1 500 UAH and Таксі 500 UAH
- **WHEN** a member opens a card with `limit` 3
- **THEN** it shows Продукти 50 %, Житло 30 %, Кафе 15 % and «Решта» with 1 category, 500 ₴ and 5 %

#### Scenario: Refund above spending
- **GIVEN** Продукти 1 000 UAH, Кафе 1 000 UAH and Одяг −500 UAH
- **WHEN** a member opens the card
- **THEN** Продукти and Кафе have 50 % each, Одяг is named apart with −500 ₴, and the total is 1 500 ₴

#### Scenario: Several assets
- **GIVEN** Подорожі with 3 000 UAH and 120 EUR, and Продукти with 1 000 UAH
- **WHEN** a member opens the card
- **THEN** UAH lists Подорожі 75 % and Продукти 25 %, and EUR lists Подорожі 100 %

#### Scenario: By folder
- **GIVEN** Продукти 1 000 UAH and Кафе 500 UAH in the folder «Їжа», and Таксі 500 UAH outside folders
- **WHEN** a member opens a card with `groupBy` `Folders`
- **THEN** it lists Їжа 1 500 ₴ with 75 % and Таксі 500 ₴ with 25 %

#### Scenario: One ranking in one currency
- **GIVEN** Подорожі with 3 000 UAH and 120 EUR at 50 UAH, and Продукти with 3 000 UAH
- **WHEN** a member opens the card in UAH
- **THEN** it lists Подорожі 9 000 ₴ with 75 % and Продукти 3 000 ₴ with 25 %

### Requirement: Top categories as a ring
With `view` `Pie` and `groupBy` `Categories` or `Folders` «Топ категорій» SHALL draw, for each asset on its own, a ring whose slices are the rows of **Top categories card** with
their shares, «Решта» included, clockwise from the top in the order of the list, per the approved mockups
(`design/dashboard-category-pie-card/`). The rows stay beside or under the ring as its legend: each with the colour of its slice, its name, amount and
share. The figures, the total, the rows below zero and what is «не враховано» SHALL be those of the list view. A row below zero is not a slice; without
a positive row no ring is drawn.

Slices SHALL be told apart not by colour alone: they are separated by gaps, and pointing at a slice or at its row, or focusing the row's link, marks both
and shows the share in the middle of the ring; otherwise the middle shows the total, in place of the heading of the list. Everything the ring says SHALL be in the rows, for a reader that does not see it.
The ring SHALL fit a card of any width and a phone without sideways scrolling, and work in the light and the dark theme.

#### Scenario: Split by category
- **GIVEN** this month Продукти 5 000 UAH, Житло 3 000 UAH, Кафе 1 500 UAH and Таксі 500 UAH
- **WHEN** a member opens a card with `view` `Pie` and `limit` 3
- **THEN** the ring has the slices Продукти 50 %, Житло 30 %, Кафе 15 % and «Решта» 5 %, and 10 000 ₴ in the middle

#### Scenario: Split by folder
- **GIVEN** Продукти 1 000 UAH and Кафе 500 UAH in the folder «Їжа», and Таксі 500 UAH outside folders
- **WHEN** a member opens a card with `view` `Pie` and `groupBy` `Folders`
- **THEN** the ring has the slices Їжа 75 % and Таксі 25 %

#### Scenario: Refund in a ring
- **GIVEN** Продукти 1 000 UAH, Кафе 1 000 UAH and Одяг −500 UAH
- **WHEN** a member opens the card
- **THEN** the ring has two equal slices, Одяг is named under it with −500 ₴ and without a share, and the total is 1 500 ₴

#### Scenario: Only refunds
- **GIVEN** the only sum of the period is Одяг −500 UAH
- **WHEN** a member opens the card
- **THEN** no ring is drawn, and the card shows the total −500 ₴ and names Одяг

#### Scenario: Several assets in rings
- **GIVEN** a card without a currency, and expenses of 4 000 UAH and 120 EUR
- **WHEN** a member opens the card
- **THEN** UAH and EUR each have a ring with its own total

#### Scenario: Marking a slice
- **WHEN** a member moves the keyboard focus to the row «Житло»
- **THEN** its slice is marked and the middle shows 30 % and «Житло»
