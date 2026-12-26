## ADDED Requirements

### Requirement: Allocation card
«Розподіл балансу» SHALL split what the card's accounts are worth now, by the valuation (`GET /api/valuation`) in the card's currency and by its prices, into
groups and the assets of each group. The groups are, by `groupBy`:

| `groupBy` | Groups |
| --- | --- |
| `Types` | the types of the assets («Фіатна валюта», «Облігація», …) |
| `Accounts` | the accounts, retired ones with a balance included and marked «архів» |
| `Folders` | the folders and accounts that lie directly in the closest folder holding every covered account, or at the top level when there is none; a folder with everything in it |
| `Assets` | none: the assets alone |

The balances of an asset SHALL be added within a group. A sum above zero is a **sector**; an amount and a **share** (its part of all sectors, in whole percent, «<1 %» for a
smaller one) belong to each asset and to each group, whose amount is the sum of its sectors. Groups, and assets in a group, are ordered by amount, largest first. A sum below zero
SHALL NOT be a sector: it is named under the split as «Нижче нуля» with its group and amount, without a share. The total of the card SHALL be the sectors less what is below
zero, which is the figure of «Чиста вартість» with the same accounts, currency and prices.

At most eight groups are shown and the others as one row «Решта» with their number. In a group an asset is shown when it is among its five largest and its share is at least 2 %, and the largest always; the others are
one row «Решта» of the group with their number, except that a single one is shown itself. With `Assets` the eight largest assets are shown and the others as «Решта».

What has no price SHALL be listed as «не враховано», never counted as zero. A card by market prices SHALL say so and name what is valued by own prices as «За власними
цінами». Without a chosen and a reporting currency the card SHALL offer to choose one. Without any balance it SHALL say that there is nothing to split yet.

An account links to its page and an asset to its own; a type, a folder and «Решта» have no link. A preview has no links.

#### Scenario: By type
- **GIVEN** in UAH: 20 000 UAH, 2 000 USD at 40, «Fund A» worth 60 000 and «Bond B» worth 40 000
- **WHEN** a member opens a card with `groupBy` `Types`
- **THEN** it shows «Фіатна валюта» 100 000 ₴ 50 % with USD 40 % and UAH 10 %, «Фонд» 30 % with «Fund A», «Облігація» 20 % with «Bond B», and the total 200 000 ₴

#### Scenario: By account
- **GIVEN** «Mono Black» with 30 000 UAH and «Брокер» with 10 000 UAH and «Fund A» worth 60 000 UAH
- **WHEN** a member opens a card with `groupBy` `Accounts`
- **THEN** it shows «Брокер» 70 % with «Fund A» 60 % and UAH 10 %, and «Mono Black» 30 % with UAH

#### Scenario: By folder
- **GIVEN** the folders «Банки» and «Інвестиції» and the account «Готівка» outside folders, all with balances
- **WHEN** a member opens a card with `groupBy` `Folders` and no accounts chosen
- **THEN** its groups are «Банки», «Інвестиції» and «Готівка», each with its assets

#### Scenario: Inside one folder
- **GIVEN** the folder «Банки» with the folders «Monobank» and «Приват»
- **WHEN** a member opens a card with `groupBy` `Folders` of the folder «Банки»
- **THEN** its groups are «Monobank» and «Приват»

#### Scenario: Assets alone
- **GIVEN** 30 000 UAH on «Mono Black», 10 000 UAH on «Готівка» and 1 500 USD at 40
- **WHEN** a member opens a card with `groupBy` `Assets`
- **THEN** it shows USD 60 % and UAH 40 %, without groups

#### Scenario: Small assets of a group
- **GIVEN** 90 000 UAH, and BTC, ETH and SOL worth 8 000, 1 500 and 500 UAH
- **WHEN** a member opens a card with `groupBy` `Types`
- **THEN** «Криптовалюта» 10 % has BTC 8 % and «Решта» with 2 assets and 2 %

#### Scenario: More than eight groups
- **GIVEN** ten accounts with different balances above zero
- **WHEN** a member opens a card with `groupBy` `Accounts`
- **THEN** it shows the eight largest and «Решта» with 2 accounts, and all shares are of the ten together

#### Scenario: Debt within a group
- **GIVEN** «Mono Black» with 30 000 UAH, «Кредитка» with −5 000 UAH and «Bank USD» with 500 USD at 40
- **WHEN** a member opens a card with `groupBy` `Types`
- **THEN** «Фіатна валюта» has UAH 25 000 ₴ and USD 20 000 ₴, nothing is below zero, and the total is 45 000 ₴

#### Scenario: Debt on its own account
- **GIVEN** the same accounts
- **WHEN** a member opens a card with `groupBy` `Accounts`
- **THEN** «Mono Black» has 60 % and «Bank USD» 40 %, «Кредитка» is named as below zero with −5 000 ₴, and the total is 45 000 ₴

#### Scenario: Nothing above zero
- **GIVEN** a card of the account «Кредитка» with −5 000 UAH
- **WHEN** a member opens the dashboard
- **THEN** no ring is drawn, and the card shows the total −5 000 ₴ and names «Кредитка»

#### Scenario: The same as the net worth beside it
- **GIVEN** «Чиста вартість» and «Розподіл балансу» of the same folder in UAH with «Ринкові ціни»
- **WHEN** a member opens the dashboard
- **THEN** both show the same sum

#### Scenario: Own prices and no price
- **GIVEN** a card with «Ринкові ціни» of an account with a bond that has only own prices and 1 «Квартира» without a price
- **WHEN** a member opens the dashboard
- **THEN** the bond is a sector and is named in «За власними цінами», and 1 «Квартира» is listed as «не враховано»

#### Scenario: From the legend
- **GIVEN** a card with `groupBy` `Accounts`
- **WHEN** a member follows «Брокер», returns and follows «Fund A»
- **THEN** the page of the account and then the page of the asset opens

#### Scenario: No currency
- **GIVEN** a wallet without a reporting currency and a card without a currency
- **WHEN** a member opens the dashboard
- **THEN** the card offers to choose a currency

### Requirement: Allocation as rings
«Розподіл балансу» SHALL draw its sectors as two rings, the groups inside and their assets outside, clockwise from the top in the order of the rows, per the approved mockups
(`design/dashboard-allocation-card/`). The outer sectors of a group SHALL lie exactly over its inner one, however small they are. With `groupBy` `Assets` there is one
ring. The exact total is shown above the rings and a short one («477 тис. ₴») in the middle. The groups with their assets stay beside or under them as the legend: each with the colour of its sector, its name, amount and share.

Assets have shades of the colour of their group. Sectors SHALL be told apart not by colour alone: they are separated by gaps, and pointing at a sector or its row, or focusing the row's link,
marks both and shows the share and the name; a marked group marks its assets, and a marked asset its group. Everything the rings say SHALL be in the rows, for a reader that does not see
them. The card SHALL fit any width and a phone without sideways scrolling, and work in the light and the dark theme.

#### Scenario: Marking a group
- **GIVEN** a card with `groupBy` `Accounts` where «Брокер» has 70 % in two assets
- **WHEN** a member moves the keyboard focus to the row «Брокер»
- **THEN** its inner sector and both outer ones are marked, and 70 % and «Брокер» are shown

#### Scenario: Edges of the rings
- **GIVEN** a group with less than 1 % of all sectors
- **WHEN** a member opens the card
- **THEN** its sector is visible on both rings and has the same edges on each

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
