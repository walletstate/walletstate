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
malformed body (`InvalidRequest`, 400).

| `type` | Settings |
| --- | --- |
| `NetWorth` | `accounts`, `folders`; `currencies`: 0–3 distinct asset ids, none meaning the wallet's reporting currency |
| `Balances` | `accounts`, `folders`; `currency`: an optional asset id to value the lines in |

`accounts` and `folders` are the accounts dimension of the ledger filter
(`wallets-ledger-filter`): each at most 50 distinct ids, a folder standing for every account in
it and its sub-folders when the card is shown. With both empty the card covers every `Asset` and
`Liability` account.

Ids in a card SHALL NOT be checked against the wallet: an id that is not in the current wallet
(unknown, deleted or of another wallet) is stored and matches nothing when the card is shown, as
in the ledger filter. Further types SHALL be addable without changing stored cards.

#### Scenario: Too many currencies
- **WHEN** a member saves a `NetWorth` card with four currencies
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.currencies`

#### Scenario: Id outside the wallet
- **WHEN** a member of W saves a `Balances` card with an account of wallet X
- **THEN** the dashboard is saved, and showing the card reveals nothing of X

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
`DashboardVersionConflict` (Conflict, 409) when `version` is not the current one.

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
Creating asks for a name and opens the new dashboard in edit mode. A dashboard without cards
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
accounts included; currencies among the wallet's currencies. Without a title the card is named by
its type. Changing the type keeps the accounts, folders, title and size.

#### Scenario: Adding a card
- **GIVEN** «Огляд» in edit mode
- **WHEN** a member adds «Чиста вартість» of the folder «Банки» in UAH and USD
- **THEN** the preview shows both totals while choosing, and the card is the last one on the dashboard after «Готово»

### Requirement: Net worth card
«Чиста вартість» SHALL show, for each chosen currency in the chosen order, the sum of the valuation
(`GET /api/valuation`) of the card's accounts now; the first currency is the main figure. What has
no price is listed beside the figures and is never counted as zero; what lacks a price in only some
of the currencies is listed with the sums that miss it. With no currency chosen and no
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

### Requirement: Balances card
«Баланси» SHALL show a line per chosen folder and per chosen account, in the order of the accounts
tree, with its balances per asset; a folder's line sums everything in it per asset, and an account
inside a chosen folder has no line of its own. Nothing chosen means a line per top-level folder
and per account outside folders. With a currency each line also has its value in it,
unless its only balance is already in that currency. An account's line links
to the account.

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

### Requirement: Card states
Each card SHALL load on its own and show its own loading and failure with a retry, so one card's
failure leaves the others working. When accounts or folders were chosen and none of them exists any
more, the card SHALL say so and offer to set it up; it SHALL NOT show the whole wallet instead.

#### Scenario: One card fails
- **GIVEN** a dashboard with «Чиста вартість» and «Баланси» where reading the valuation fails
- **WHEN** a member opens it
- **THEN** «Чиста вартість» shows the failure with «Спробувати ще раз» and «Баланси» its lines

#### Scenario: Chosen folder was deleted
- **GIVEN** a «Чиста вартість» card of only the folder «Старі картки», which was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that its accounts no longer exist and shows no sum
