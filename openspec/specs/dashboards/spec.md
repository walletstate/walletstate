# dashboards Specification

## Purpose

The saved dashboards of a wallet in the `dashboards` module: their fields, cards, versions and isolation, and the «Головна» screen that shows them as tabs of cards and edits them. A dashboard holds configuration only; its cards read their data through the endpoints of the modules that own it.

## Requirements

### Requirement: Dashboard fields and validation
A dashboard SHALL have an `id`, a `name`, an `idx` (its position among the wallet's dashboards,
from 0 without gaps), a `version` (from 1, one more after every change of its content) and
`cards`, an ordered list. Two dashboards may have the same name. A card SHALL have:

| Field | Rule |
| --- | --- |
| `title` | optional; 1–64 characters after trimming |
| `width` | columns of 12 on a wide layout: `3`, `4`, `6`, `8` or `12` |
| `height` | rows: 1–6 |
| `content` | the card's type and the settings of that type (**Card types**) |

The dashboard's `name` is 1–64 characters after trimming; it holds at most 40 cards. Invalid
fields SHALL be reported together as `ValidationFailed` (Invalid, 400), each with its path, for
example `cards[2].width`.

#### Scenario: Invalid fields are reported together
- **WHEN** a member creates a dashboard with a blank name and a third card of width 5
- **THEN** the response is `400` with `ValidationFailed` naming `name` and `cards[2].width`, and nothing is stored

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

### Requirement: List dashboards
`GET /api/dashboards` (wallet route) SHALL return every dashboard of the current wallet with its
cards, ordered by `idx`. The list is not paged: it is bounded by the limit of 20 dashboards.

Authorization: any member of the current wallet. Declared errors: none.

#### Scenario: Shared by the members
- **GIVEN** a member of W created «Огляд» and wallet X has «Бюджет»
- **WHEN** another member of W lists dashboards
- **THEN** the response holds «Огляд» with its cards and nothing from X

### Requirement: Create a dashboard
`POST /api/dashboards` (wallet route) SHALL create a dashboard from `{ name, cards }` in the
current wallet after the existing ones, with version 1, and return it with `201`.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid,
400); `DashboardLimitReached` (Conflict, 409) when the wallet already has 20.

#### Scenario: First dashboard
- **GIVEN** a wallet without dashboards
- **WHEN** a member creates «Огляд» without cards
- **THEN** the response is `201` with `idx` 0, `version` 1 and no cards

#### Scenario: Limit of dashboards
- **GIVEN** a wallet with 20 dashboards
- **WHEN** a member creates another
- **THEN** the response is `409` with `DashboardLimitReached` and nothing is stored

### Requirement: Change a dashboard
`PUT /api/dashboards/{dashboardId}` (wallet route) SHALL replace the name and all cards with
`{ version, name, cards }` when `version` is the current one, and return the dashboard with
`200` and its next version.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid,
400); `DashboardNotFound` (NotFound, 404), also for a dashboard of another wallet;
`DashboardVersionConflict` (Conflict, 409) when `version` is not the current one;
`DashboardCardNotStored` (Invalid, 400) when a placeholder names a place the dashboard does not have.

#### Scenario: Cards are replaced in the given order
- **GIVEN** «Огляд», version 1, with the cards A and B
- **WHEN** a member changes it with version 1 to the cards B, C
- **THEN** the response is `200` with version 2 and the cards B, C in that order

#### Scenario: Two members change the same dashboard
- **GIVEN** two members read «Огляд» at version 1 and the first saved a change
- **WHEN** the second saves theirs with version 1
- **THEN** the response is `409` with `DashboardVersionConflict` and the first member's change stays

### Requirement: Move a dashboard
`POST /api/dashboards/{dashboardId}/move` (wallet route) SHALL move a dashboard to `{ index }`
among the wallet's dashboards (an index past the end places it last), renumber them without gaps
and return all of them in their new order with `200`. Moving SHALL NOT change a version.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid,
400) naming a negative `index`; `DashboardNotFound` (NotFound, 404).

#### Scenario: Another main dashboard
- **GIVEN** «Огляд» (0), «Інвестиції» (1) and «Готівка» (2)
- **WHEN** a member moves «Готівка» to index 0
- **THEN** the order is «Готівка», «Огляд», «Інвестиції» with `idx` 0, 1, 2 and unchanged versions

### Requirement: Delete a dashboard
`DELETE /api/dashboards/{dashboardId}` (wallet route) SHALL delete a dashboard for good,
renumber the others and return `204`. The last dashboard may be deleted too.

Authorization: any member of the current wallet. Declared errors: `DashboardNotFound`
(NotFound, 404).

#### Scenario: Deleting the main dashboard
- **GIVEN** «Огляд» (0) and «Інвестиції» (1)
- **WHEN** a member deletes «Огляд»
- **THEN** the response is `204` and «Інвестиції» has `idx` 0

### Requirement: Dashboard isolation in the database
The table of dashboards SHALL be wallet-scoped with row-level security enabled and forced, so that a
transaction of one wallet neither reads nor writes another wallet's dashboards.

#### Scenario: Another wallet's dashboard
- **WHEN** a member of W changes, moves or deletes a dashboard of wallet X
- **THEN** the response is `404` with `DashboardNotFound` and nothing changes

#### Scenario: Isolation without the service
- **WHEN** a transaction with the wallet context of W reads every dashboard row or inserts one for X
- **THEN** it sees only rows of W and the insert is refused

### Requirement: Dashboards on «Головна»
«Головна» SHALL show the current wallet's dashboards as tabs in their order, per the approved
mockups (`design/dashboards/`). `/home` opens the first, the main dashboard; every dashboard has
an address of its own (`/home/{dashboardId}`), and an address of an unknown dashboard leads to
`/home`. With one dashboard its name is shown without a row of tabs. Tabs that do not fit scroll
sideways.

A dashboard's menu SHALL offer «Редагувати», «Новий дашборд», moving it left or right, and
«Видалити», which asks for confirmation. Tabs can also be dragged.

With no dashboards the screen SHALL explain what a dashboard is and offer «Створити дашборд».
Creating asks for a name, with the focus in its field, and opens the new dashboard in edit mode. A dashboard without cards
offers «Додати картку».

#### Scenario: First visit
- **GIVEN** a wallet without dashboards
- **WHEN** a member opens «Головна», chooses «Створити дашборд» and names it «Огляд»
- **THEN** «Огляд» opens in edit mode and offers to add a card

#### Scenario: Switching tabs
- **GIVEN** the dashboards «Огляд» and «Інвестиції»
- **WHEN** a member opens the tab «Інвестиції» and reloads the page
- **THEN** «Інвестиції» is shown again

#### Scenario: Deleted dashboard in the address
- **WHEN** a member opens the address of a dashboard that was deleted
- **THEN** the main dashboard is shown

#### Scenario: Naming from the keyboard
- **WHEN** a member chooses «Створити дашборд», types «Огляд» and presses Enter
- **THEN** «Огляд» is created and opens in edit mode

### Requirement: Card grid
Cards SHALL flow in their order through a grid of 12 columns: each takes the next place it fits,
and a later, smaller card may fill a gap before it. On a tablet-sized layout cards of width 3 and 4 take
half the row and wider ones the whole row. On a phone every card takes the whole width, in order, and
is as tall as its content. On the wider layouts a card whose content is taller than its height
scrolls inside, also by keyboard.

#### Scenario: The same dashboard on three widths
- **GIVEN** cards of width 4, 4, 4 and 12
- **WHEN** a member opens the dashboard on a wide, a tablet-sized and a phone-sized window
- **THEN** the first three cards share one row, then two share a row, then each has a row of its own, and the order of the cards is the same

### Requirement: Dashboard edit mode
«Редагувати» SHALL open the dashboard in edit mode, where a member renames it and adds, sets up,
moves, resizes and removes cards. Nothing is stored until «Зберегти», which saves the whole
dashboard; «Скасувати» returns to the stored one. Leaving with unsaved changes (another tab or
page, another wallet) SHALL ask first.

Cards SHALL be moved by dragging, and by the actions «Перемістити раніше» and «Перемістити
далі»; resized by dragging the corner in steps of the grid, and by choosing the width and height
in the card editor. A move made with an action is announced to screen readers and keeps the focus
on the card. On a phone the edit mode has no dragging or resizing by a corner; the actions and
the editor remain.

When another member changed the dashboard meanwhile, saving SHALL keep the edit mode with the
member's changes, say what happened and offer «Завантажити нову версію», which drops those
changes. When it was deleted meanwhile, the screen SHALL say so and offer to save it as a new
dashboard.

#### Scenario: Rearranging by keyboard
- **GIVEN** «Огляд» in edit mode with the cards «Чиста вартість» and «Баланси»
- **WHEN** a member chooses «Перемістити раніше» on «Баланси» from the keyboard and saves
- **THEN** «Баланси» comes first, also after a reload and for the other members

#### Scenario: Cancelling
- **WHEN** a member removes a card and chooses «Скасувати»
- **THEN** the card is shown again and nothing was stored

#### Scenario: Leaving with unsaved changes
- **WHEN** a member with unsaved changes opens «Операції»
- **THEN** they are asked whether to leave, and staying keeps the changes

#### Scenario: Conflict on saving
- **GIVEN** another member saved «Огляд» while this one was editing it
- **WHEN** this member saves
- **THEN** they see that the dashboard has changed, their cards are still on the screen, and «Завантажити нову версію» shows the other member's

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

### Requirement: Balances card
«Баланси» SHALL show a line per chosen folder and per chosen account, in the order of the accounts
tree, with its balances per asset; a folder's line sums everything in it per asset, and an account
inside a chosen folder has no line of its own. Nothing chosen means a line per top-level folder
and per account outside folders. With a currency each line also has its value in it,
unless its only balance is already in that currency. An account's line links
to the account. A folder inside another is named by its path from the top level, «Monobank › Картки».

A retired account without a balance is left out, unless it was chosen itself; a shown retired
account is marked «архів».

#### Scenario: Folder and account
- **GIVEN** a card of the folder «Банки» (Mono Black 4 000 UAH, Bank USD 100 USD) and the account «Готівка» (500 UAH), valued in UAH at 41.5
- **WHEN** a member opens the dashboard
- **THEN** «Банки» shows 4 000 ₴ and 100 $ with ≈ 8 150 ₴, and «Готівка» 500 ₴

#### Scenario: Account retired later
- **GIVEN** a card of the account «Privat», which was then retired with 0 UAH
- **WHEN** a member opens the dashboard
- **THEN** «Privat» is shown with the mark «архів»

#### Scenario: Folders of the same name
- **GIVEN** the folders «Monobank» and «Приват», each with a folder «Картки»
- **WHEN** a member opens a dashboard with a card of both folders «Картки»
- **THEN** its lines are «Monobank › Картки» and «Приват › Картки»

### Requirement: Card states
Each card SHALL load on its own and show its own loading and failure with a retry, so one card's
failure leaves the others working. When accounts or folders were chosen and none of them exists any
more, the card SHALL say so and offer to set it up; it SHALL NOT show the whole wallet instead.

A card with a filter SHALL say so too when the filter can match nothing because of what no longer
exists: a folder of the filter is gone, or every value of its accounts, categories, assets or
subjects is. When the filter matches but there are no sums, the card SHALL say that the period has
no income or expenses; «Операції» says that there are no entries for its filter, or, when the filter is
empty, that the wallet has none yet.

When folders or subjects of «Найближчі виплати» were chosen and none of them exists any more, the card
SHALL say so and offer to set it up. A card whose currency the wallet cannot see any more SHALL say so and offer to set it up. A chart without a
currency in a wallet without a reporting one SHALL offer to choose one. A chart whose step gives more than
400 points for its period SHALL say so and offer to set it up. «Чиста вартість у часі» without points SHALL say
that there is nothing to show yet, and for a period that has not started, that it has not.

A card that reads several sources SHALL show the failure when any
of them fails, never a part as if it were all.

#### Scenario: One card fails
- **GIVEN** a dashboard with «Чиста вартість» and «Баланси» where reading the valuation fails
- **WHEN** a member opens it
- **THEN** «Чиста вартість» shows the failure with «Спробувати ще раз» and «Баланси» its lines

#### Scenario: Chosen folder was deleted
- **GIVEN** a «Чиста вартість» card of only the folder «Старі картки», which was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that its accounts no longer exist and shows no sum

#### Scenario: Folder of a filter was deleted
- **GIVEN** a «Витрати й доходи» card filtered by the folders «MonoBank» and «Старі картки», which was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that a part of its filter no longer exists, offers to set it up and shows no sums

#### Scenario: Month without entries
- **GIVEN** a card of «Цей місяць» on the first day of a month without entries
- **WHEN** a member opens the dashboard
- **THEN** the card says that there are no income or expenses in the period

#### Scenario: No entries for the filter
- **GIVEN** an «Операції» card filtered by the tag `trip=lviv`, which no entry has
- **WHEN** a member opens the dashboard
- **THEN** the card says that there are no entries for its filter

#### Scenario: Deposits fail to load
- **GIVEN** a «Найближчі виплати» card and reading the deposits fails while the holdings are read
- **WHEN** a member opens the dashboard
- **THEN** the card shows the failure with «Спробувати ще раз» and no payments

#### Scenario: Step too small for the period
- **GIVEN** a chart from 1 November 2025 without an end and with the step `day`
- **WHEN** a member opens the dashboard on 13 December 2026, when it would have 408 points
- **THEN** the card says that the step is too small for its period and offers to set it up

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

### Requirement: Income and expenses card
«Витрати й доходи» SHALL show, from `GET /api/analytics/categories` with the card's filter, the
income, the expenses and the result (income minus expenses) of the period per asset, in the
wallet's asset order and with the signs of «Аналітика». Amounts in different assets SHALL NOT be added.

With a `currency` the sums SHALL be those of the query with `in` (**Sums in one currency** of `wallets-analytics`): one
group in that currency. What has no price SHALL be listed as «не враховано», the income and the expenses of an
asset told apart, and never counted as zero.

With `compare` `Previous` each figure also has the sum of the previous period as
`wallets-analytics` defines it, and income and expenses the difference in whole percent by the
rules of «Аналітика» («—» when there is none). When the period has no previous one the card SHALL
say so and show the sums alone. The meaning of a difference or of a result SHALL NOT be carried by
colour alone.

#### Scenario: Month against the previous one
- **GIVEN** it is 13 December, and this month has income 40 000 UAH and expenses 12 000 UAH against 40 000 and 10 000 on 1–13 November
- **WHEN** a member opens a dashboard with a card of «Цей місяць»
- **THEN** it shows income 40 000 ₴ (0 %), expenses 12 000 ₴ (+20 %) and the result +28 000 ₴ against +30 000 ₴

#### Scenario: Two assets
- **GIVEN** expenses of 3 000 UAH and 120 EUR in the period
- **WHEN** a member opens the dashboard
- **THEN** the card shows UAH and EUR as separate groups

#### Scenario: Open period
- **GIVEN** a card from 1 January 2026 without an end, with `compare` `Previous`
- **WHEN** a member opens the dashboard
- **THEN** the sums are shown without a comparison and the card says that there is no previous period

#### Scenario: In one currency
- **GIVEN** expenses of 3 000 UAH and, on days when 1 EUR is 50 UAH, 120 EUR, and 2 units of a custom asset without a price
- **WHEN** a member opens the dashboard with a card in UAH
- **THEN** expenses are 9 000 ₴, and the card lists the 2 units as not counted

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

### Requirement: Filter of a card on the dashboard
A card with a filter SHALL name its period (the name of a preset, or the dates) with the dates it
covers. When the filter sets anything else, the card SHALL say by what it is narrowed: the first
two values as the filter chips name them and the number of the others.

«Операції» names its period without the dates of a preset, and «За весь час» when it has none.

A card SHALL link to «Операції» with its filter, and a card of sums also to «Аналітика» with its
filter and comparison, and with the card's currency (`in=<assetId>`) or each asset on its own (`in=own`), as the card shows them.
«Витрати й доходи в часі» links to «Аналітика» with its step too and without a comparison. «Чиста вартість у часі» names its period and the
chosen accounts in the same way, and links only to the tab «Чиста вартість», with its period, accounts, folders, currency and step.
In «Топ категорій» a category's row links to «Операції» as its sum in «Аналітика» does, and a
folder's row to the entries of the categories it sums, in that asset; a row converted into the card's currency keeps the filter's
assets instead. A slice of a ring opens what its row does.
Both screens then show the
same figures or the entries behind them. A preview has no links.

#### Scenario: Narrowed card
- **GIVEN** a card of «Цей місяць» with the account «Mono Black», the category «Кафе» and the tag `trip=lviv`
- **WHEN** a member opens the dashboard
- **THEN** it reads «Цей місяць» with its dates, «Рахунок: Mono Black», «Категорія: Кафе» and that there is 1 more

#### Scenario: From the card to the analytics
- **WHEN** a member follows «Аналітика» on that card
- **THEN** «Аналітика» opens with the same period, account, category and tag, each asset on its own, and the same sums

#### Scenario: Folder narrowed by the filter
- **GIVEN** a card by folders whose filter has only the category «Кафе» of the folder «Їжа»
- **WHEN** a member follows the row «Їжа»
- **THEN** «Операції» lists entries of «Кафе», not of the other categories of «Їжа»

#### Scenario: From a chart to the analytics
- **GIVEN** a «Чиста вартість у часі» card of the folder «Банки» in USD by quarters
- **WHEN** a member follows «Аналітика» on it
- **THEN** the tab «Чиста вартість» opens with the same period, folder, currency and step, and the same line

#### Scenario: From a slice to the entries
- **GIVEN** a «Топ категорій» card as a ring by folders, with «Кафе» and «Продукти» in the folder «Їжа»
- **WHEN** a member chooses the slice «Їжа»
- **THEN** «Операції» lists the entries of «Кафе» and «Продукти» of the card's period, as from the row «Їжа»

### Requirement: Entries card
«Операції» SHALL list the newest entries that match the card's filter, at most `limit`, in the order of
`GET /api/entries`. Each row has the icon of the entry's kind, the description or the kind, the
accounts involved, the date, and the amounts with the signs of «Операції», and links to the entry.
When more entries match, the card SHALL say so with a link to «Операції» with its filter.

#### Scenario: Latest entries of an account
- **GIVEN** 12 entries on «Mono Black» and newer ones on «Privat», and a card filtered by «Mono Black» with `limit` 5
- **WHEN** a member opens the dashboard
- **THEN** the card lists the 5 newest entries of «Mono Black», newest first, and a link to the others

#### Scenario: From the card to the entries
- **WHEN** a member follows «Операції» on that card
- **THEN** «Операції» opens filtered by «Mono Black» with the same 5 entries on top

#### Scenario: Opening an entry
- **WHEN** a member chooses a row of the card
- **THEN** the page of that entry opens

### Requirement: Unsorted card
«Нерозібране» SHALL show the number of entries in the queue and the balance of `Unsorted` per asset
(`GET /api/unsorted/summary`), a positive one with a plus, and link to that page. With
an empty queue the card SHALL say that everything is sorted.

#### Scenario: Entries wait
- **GIVEN** 7 entries in the queue with a balance of +1 200 UAH and −50 USD
- **WHEN** a member opens the dashboard
- **THEN** the card shows 7 entries, +1 200 ₴ and −50 $, and «Розібрати» opens the queue

#### Scenario: Everything is sorted
- **GIVEN** an empty queue
- **WHEN** a member opens the dashboard
- **THEN** the card says that everything is sorted

### Requirement: Upcoming payments card
«Найближчі виплати» SHALL show, from `GET /api/deposits` and `GET /api/holdings`, for the chosen
deposits and holdings that are not archived:

- **«До запису»**: every `Due` accrual and payment, oldest first. A holding payment shows the net of
  its parts that are still due.
- **«Попереду»**, nearest first, dated after today and at most `days` days ahead in the wallet's zone: the
  next accrual of each deposit without due ones, the next payment of each holding, the end of a
  deposit's term and the redemption of a bond that is held. A redemption is one row, even when it is also
  the next payment.

Each row SHALL have the name of the subject as a link to it, what it is (accrual, coupon, distribution,
dividend, redemption, end of the term), its date and its net amount. A date in «До запису» also says how long
ago it was, or that it is today. The amount of an upcoming accrual and of a payment with `forecast`
SHALL be marked «прогноз», not by colour alone. An amount that is not known SHALL be said to be unknown
and never shown as zero. The end of a deposit's term shows no amount, so that its balance does not look
like income; a deposit that renews says so.

Together the card shows at most `limit` rows, «До запису» first, and the number of the others. The heading
of «До запису» has the number of all its payments. The card SHALL link to «Інструменти».

With nothing due and nothing within the days, the card SHALL say so and name the date of the next
payment after them, when there is one. When there are no deposits and holdings among the chosen, it
SHALL say that instead.

#### Scenario: Due and upcoming
- **GIVEN** it is 19 December 2026; «Депозит Mono» has an unrecorded accrual of 6 December with net 109.87 UAH, «ОВДП 238968» has a coupon of 10 January 2027 with net 2 485.50 UAH, and «Inzhur REIT» a forecast distribution of 20 January 2027 with net 946 UAH
- **WHEN** a member opens a dashboard with a card of 90 days
- **THEN** «До запису» has the accrual of 6 December, «13 днів тому», with 109.87 ₴, and «Попереду» has the coupon with 2 485.50 ₴ and then the distribution with 946 ₴ marked «прогноз»

#### Scenario: More than the limit
- **GIVEN** 4 due payments, 3 upcoming ones and `limit` 5
- **WHEN** a member opens the dashboard
- **THEN** the card shows the 4 due ones, the nearest upcoming one and that there are 2 more

#### Scenario: Partly recorded payment
- **GIVEN** a due coupon with a recorded part of 1 657.00 UAH and a due part of 828.50 UAH
- **WHEN** a member opens the dashboard
- **THEN** its row in «До запису» shows 828.50 ₴

#### Scenario: Coupon and redemption on one day
- **GIVEN** a held bond whose last coupon and redemption are both on 10 February 2027
- **WHEN** a member opens the dashboard on 19 December 2026
- **THEN** «Попереду» has a row for the coupon and a row for the redemption

#### Scenario: Nothing soon
- **GIVEN** a card of 30 days and the only next payment on 10 June 2027, seen on 19 December 2026
- **WHEN** a member opens the dashboard
- **THEN** the card says that there are no payments in the next 30 days and that the next one is on 10 June 2027

#### Scenario: Chosen folder of subjects
- **GIVEN** a card of the folder «ОВДП» with two bonds, and a deposit outside it with a due accrual
- **WHEN** a member opens the dashboard
- **THEN** only payments of the two bonds are shown

### Requirement: Fresh data in cards
Cards SHALL read their data each time «Головна» is opened. When a member writes entries, records, links or
skips a payment, or merges or completes unsorted entries in the app while a dashboard is on the screen, the
cards SHALL read their data again, keeping the former figures until the answer comes. Changes made elsewhere
(by another member or an import) are shown the next time «Головна» is opened.

#### Scenario: New entry from the dashboard
- **GIVEN** a dashboard with an «Операції» card on the screen
- **WHEN** a member adds a spending with «Нова операція»
- **THEN** the card shows it without a reload

#### Scenario: Recorded payment
- **GIVEN** a «Найближчі виплати» card with a due accrual
- **WHEN** a member follows it, records it and returns to «Головна»
- **THEN** the accrual is no longer in «До запису»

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

### Requirement: Charts in cards
A chart in a card SHALL fill the height the card leaves it, and keep a readable least height below which the card
scrolls; on a phone it has a height of its own. It SHALL keep the keyboard, the readout and the table of **Charts**; where the result
does not fit the readout, the table still has it. Marking a point SHALL NOT change the size of the drawing. The readout, the table and the
mark belong to the card on the screen and are not saved. A refresh after a write SHALL keep the former drawing until the answer comes.

Cards that ask the same question SHALL share one request.

#### Scenario: Making a chart taller
- **GIVEN** a dashboard in edit mode with a chart card 3 rows high
- **WHEN** a member makes it 5 rows high
- **THEN** the chart is drawn taller in the new space, without a gap under it and without scrolling

#### Scenario: Narrow card
- **WHEN** a chart of 12 months is in a card of width 3
- **THEN** it is drawn without scrolling sideways, some labels of the months are left out, and every month can still be marked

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

### Requirement: Cards this version cannot read
A stored card whose `content` this version cannot read, because its `type` is unknown or a setting of a known type has a value it does not
know or allow, SHALL NOT make other cards or dashboards unavailable. Every answer with a dashboard SHALL return such a card in its place with its title, width and
height and the content `Unsupported { place, storedType }`: its position in the stored dashboard, from 0, and the stored `type`. The
settings themselves SHALL NOT be returned; `storedType` is absent when the stored content has none. Listing dashboards SHALL log a warning for each such card, naming the
dashboard, the place and the type, without the settings.

In a change of the dashboard, `Unsupported` with a `place` SHALL mean the card stored at that place in the version being replaced: its stored
content is kept whole, and it takes the title, the width, the height and the position sent. `storedType` is ignored. A stored card that is not
sent is removed, like any other. The same place twice SHALL be `ValidationFailed` naming `cards[i].content.place`; a place the dashboard does not have
is `DashboardCardNotStored`, and nothing changes. `DashboardVersionConflict` is reported first. In a new dashboard `Unsupported` SHALL be
`ValidationFailed` naming `cards[i].content.type`.

A stored card without a valid frame (title, width, height) is damaged data, not a card of a newer version, and is reported as a server error.

#### Scenario: Unknown type among other cards
- **GIVEN** «Огляд» with the cards «Чиста вартість» and one stored with the type `Sparkline`, and the dashboard «Інвестиції»
- **WHEN** a member lists dashboards
- **THEN** both dashboards are returned, «Чиста вартість» as it was saved and the other card as `Unsupported` with `place` 1 and `storedType` `Sparkline`

#### Scenario: Known type with settings of a newer version
- **GIVEN** an `Allocation` card stored with `groupBy` `Colours`
- **WHEN** a member lists dashboards
- **THEN** the card is returned as `Unsupported` with `storedType` `Allocation`

#### Scenario: Known type with a period of a newer version
- **GIVEN** a `NetWorthTrend` card stored with `period` `last-24-months` and a `TopCategories` card with `limit` 15
- **WHEN** a member lists dashboards, then renames this one and saves
- **THEN** both are returned as `Unsupported`, the response to the change is `200`, and both keep their stored settings

#### Scenario: Renaming keeps the stored card
- **GIVEN** a card stored with the type `Sparkline` and the settings `series` 1, 2
- **WHEN** a member renames the dashboard, puts another card before it and saves
- **THEN** the response is `200`, and the stored card still has its type and settings, now in the second place

#### Scenario: Resizing the placeholder
- **WHEN** a member changes the width of the placeholder and saves
- **THEN** the stored card has the new width and its content is unchanged

#### Scenario: Leaving the placeholder out
- **WHEN** a member saves the dashboard without the placeholder
- **THEN** the stored card is removed

#### Scenario: Place that is not stored
- **GIVEN** a dashboard with 2 cards
- **WHEN** a member saves it with `Unsupported` of `place` 5
- **THEN** the response is `400` with `DashboardCardNotStored` and nothing changes

#### Scenario: Same place twice
- **WHEN** a member saves two cards `Unsupported` of `place` 1
- **THEN** the response is `400` with `ValidationFailed` naming the `place` of the second, and nothing changes

#### Scenario: Conflict before a wrong place
- **GIVEN** another member removed a card meanwhile
- **WHEN** this member saves the former version with a placeholder of the last place
- **THEN** the response is `409` with `DashboardVersionConflict`

#### Scenario: Placeholder in a new dashboard
- **WHEN** a member creates a dashboard with an `Unsupported` card
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.type`, and nothing is stored

### Requirement: Placeholder of a card
«Головна» SHALL show an `Unsupported` card in its place and size, named by its title, else by its type when the page knows it, else «Картка нового
типу», and say that this version cannot show the card and that its settings are kept, per the approved mockups
(`design/keep-unknown-dashboard-cards/`). In edit mode it SHALL be moved by its menu, resized and removed like other cards, but not set up; the editor SHALL NOT offer such a type.

When the dashboard was deleted while it was edited, saving it as a new one SHALL leave the placeholders out, and the notice SHALL say so beforehand.

#### Scenario: Card of a newer version
- **GIVEN** a dashboard with «Чиста вартість» and a card stored by a newer version
- **WHEN** a member opens «Головна» after going back to this version
- **THEN** «Чиста вартість» shows its sum, and the other card says that this version cannot show it and that its settings are kept

#### Scenario: Rearranging around the placeholder
- **WHEN** a member moves «Чиста вартість» after the placeholder, saves, and the app is upgraded again
- **THEN** the card of the newer version works as before, in the first place

#### Scenario: Deleted dashboard with a placeholder
- **GIVEN** another member deleted the dashboard while this one was editing it
- **WHEN** this member saves
- **THEN** the notice says that the card this version cannot show will not be in the new dashboard, and «Зберегти як новий» saves the others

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

### Requirement: Diagram beside its rows
In a card that shows a ring or two rings with their rows beside them («Розподіл балансу», «Топ категорій»), on a layout where cards have a height, the rows SHALL scroll while the head of the card and the
diagram keep their place, per the approved mockups (`design/fix-dashboard-rings-scroll/`). The head is what the card shows, its period and filter, and its total. The notes about the rows stand after them and scroll with them.

The diagram SHALL be drawn small enough to be seen whole in the height that is left. With several assets each diagram stays, under its own heading, while its own rows pass, and then gives way to the next one.

The card SHALL have one scrolling region, never one inside another; when it scrolls it is reached by the keyboard and named after the card. Where the rows stand under the diagram, in a card of one or two rows
of the grid, and on a phone, the card behaves as **Card grid** says.

#### Scenario: Long rows beside two rings
- **GIVEN** a «Розподіл балансу» card by accounts of width 6 and height 4, whose rows do not fit
- **WHEN** a member scrolls to the last row
- **THEN** the last row is seen, and the rings, the name of the split and the total are where they were

#### Scenario: One ring
- **GIVEN** a «Топ категорій» card as a ring by folders whose rows do not fit
- **WHEN** a member scrolls to the last row
- **THEN** the ring, the period and the links of the card are where they were

#### Scenario: By the keyboard
- **WHEN** a member moves the focus to the scrolling region of such a card and presses End
- **THEN** the last row is seen and the diagram is where it was

#### Scenario: Low card
- **WHEN** such a card has the height 3
- **THEN** the whole diagram is seen, smaller than in a taller card

#### Scenario: Several assets
- **GIVEN** a «Топ категорій» card on two rings with UAH and EUR
- **WHEN** a member scrolls from the rows of UAH to those of EUR
- **THEN** the rings of UAH stay until its rows end, and then those of EUR take their place

#### Scenario: Rows under the diagram
- **WHEN** such a card has the width 3, or is opened on a phone
- **THEN** the diagram scrolls away together with the card or the page, as before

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
