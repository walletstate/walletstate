## MODIFIED Requirements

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

A card of sums SHALL offer the wallet's currencies and «Кожна окремо»; a chart the wallet's currencies and the
steps that give at most 400 points for its period, the chosen one always among them. «Чиста вартість у часі» offers only the period
and the accounts with their folders.

Changing the type SHALL keep the title, the size and what the types share: the whole filter
between two types with a filter, otherwise the chosen accounts and folders of accounts, those that
no longer exist included. Types with a period share it, the two charts their step, and cards of sums and charts their currency. A period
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
