# wallets-accounts Specification

## Purpose

Typed accounts of a wallet in the `wallets` module: asset, liability and equity accounts and the income and expense categories, each in the folder tree of its kind with server-kept order, the system accounts every wallet gets, Row-Level Security on `accounts` and `account_assets`, and the «Рахунки» and «Категорії» screens of the web app.

## Requirements

### Requirement: Account fields and validation
An `Account` ([domain-model.md](../../../../project/architecture/domain-model.md#account))
SHALL have `id`, `type` (`Asset` | `Liability` | `Equity` | `Income` | `Expense`), `role`
(`Conversion` | `Opening` | `Unsorted`, system accounts only, otherwise null), `folder` (a
`FolderId` or null), `name`, `supportedAssets` (ordered `AssetId` list), `icon` (an `IconId`
or null), `tags` (ordered `{ key, value }` list), `idx` and `isActive`. The API SHALL NOT expose the wallet an account belongs to.

The type decides the account's **tree** and the folder kind it lives in: `Asset`,
`Liability` and `Equity` → `Accounts`; `Income` → `Income`; `Expense` → `Expense`. The type is
fixed at creation.

| Field | Rule |
| --- | --- |
| `name` | 1–64 characters after trimming; unique among the wallet's non-system accounts of the same tree, compared case-insensitively (retired accounts included) |
| `folder` | null (top level of the tree) or a folder of the current wallet whose kind is the account's tree |
| `supportedAssets` | at most 50, no repeats; each asset added by the request must be an active wallet asset of the current wallet (see `wallets-wallet-assets`) whose catalogue asset is active; assets already listed may stay after they are disabled or retired. Empty means any enabled asset |
| `icon` | null or 64 lowercase hex characters; an icon visible to the current wallet (`IconNotFound`, NotFound, 404; see `icons-library`) |
| `tags` | at most 20; key and value 1–50 characters after trimming; keys unique |
| `idx` | kept by the server: the accounts of one folder (or of a tree's top level) are numbered `0..n-1` without gaps after every change |
| count | at most 1000 non-system accounts per wallet and tree |

Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (Invalid, 400).

#### Scenario: Invalid fields are reported together
- **WHEN** a member creates an account with a blank name, the same asset twice in `supportedAssets` and a tag with a 51-character value
- **THEN** the response is `400` with `ValidationFailed` naming `name`, `supportedAssets[1]` and `tags[0].value`, and nothing is created

#### Scenario: Name is trimmed
- **WHEN** a member creates an account named «  Mono Black  »
- **THEN** the account's name is «Mono Black»

#### Scenario: Malformed icon is rejected
- **WHEN** a member creates an account with `icon: "bank"`
- **THEN** the response is `400` with `ValidationFailed` naming `icon`

#### Scenario: Unknown icon is rejected
- **WHEN** a member creates an account with a well-formed icon id that no visible icon has
- **THEN** the response is `404` with `IconNotFound`, and nothing is created

### Requirement: System accounts
Every wallet SHALL have exactly one account with each role `Conversion`, `Opening` and
`Unsorted`, created in the same transaction as the wallet, with type `Equity`, no folder,
no supported assets, no tags and `isActive` true. They are not part of any tree's order or
name uniqueness and do not count towards the account limit. Updating, moving or retiring a
system account SHALL be refused with `SystemAccountReadOnly` (Conflict, 409).

#### Scenario: New wallet has its system accounts
- **WHEN** a user creates a wallet and lists its accounts
- **THEN** the list holds exactly one `Conversion`, one `Opening` and one `Unsorted` account, all `Equity` with no folder

#### Scenario: System account cannot be changed
- **WHEN** a member updates, moves or retires the `Unsorted` account
- **THEN** the response is `409` with `SystemAccountReadOnly` and nothing changes

#### Scenario: System account name does not block a user account
- **WHEN** a member creates an `Equity` account with the same name as a system account
- **THEN** the account is created

### Requirement: List accounts
`GET /api/accounts` (wallet route) SHALL return every account of the current wallet, active
and retired, system accounts included, as a flat list ordered by tree (`Accounts`,
`Income`, `Expense`), then folder, then `idx`, system accounts after the accounts tree. The
list is not paged: it is bounded by the account limit, and the client builds the trees from
`folder` together with `listFolders`.

Authorization: any member of the current wallet. Declared errors: none.

#### Scenario: Only the wallet's accounts are listed
- **GIVEN** wallet W has accounts «Mono Black» and «Продукти» and wallet X has «Готівка»
- **WHEN** a member of W lists accounts
- **THEN** the response holds «Mono Black», «Продукти» and W's three system accounts, and nothing from X

#### Scenario: Retired accounts are included
- **GIVEN** W has an active account and a retired one
- **WHEN** a member lists accounts
- **THEN** both are returned, the retired one with `isActive` false

### Requirement: Create an account
`POST /api/accounts` (wallet route) SHALL create an account from `{ type, folder?, name,
supportedAssets, icon?, tags }` in the current wallet, active, placed last in
its folder, and return it with `201`.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`
(Invalid, 400); `AccountFolderNotFound` (NotFound, 404) when `folder` is not a folder of the
current wallet of the account's tree; `SupportedAssetNotFound` (NotFound, 404) when an asset
is not an active wallet asset of the current wallet or its catalogue asset is retired; `AccountNameTaken` (Conflict, 409);
`AccountLimitReached` (Conflict, 409).

#### Scenario: Member creates an account and a category
- **GIVEN** W has an accounts folder «Банки», an expense folder «Їжа» and enabled assets UAH and USD
- **WHEN** a member creates `Asset` «Mono Black» in «Банки» with `supportedAssets` [UAH, USD], then `Expense` «Продукти» in «Їжа»
- **THEN** both responses are `201`; «Mono Black» has `supportedAssets` [UAH, USD] in that order, no icon, no tags, `isActive` true and `idx` 0

#### Scenario: Folder of another tree is not found
- **WHEN** a member creates an `Expense` account in the accounts folder «Банки», or in a folder of wallet X
- **THEN** the response is `404` with `AccountFolderNotFound` and nothing is created

#### Scenario: Name is unique within a tree
- **GIVEN** W has an `Asset` account «Готівка»
- **WHEN** a member creates a `Liability` account «готівка», then an `Expense` account «Готівка»
- **THEN** the first is `409` with `AccountNameTaken`, and the second is created

#### Scenario: Supported assets must be visible and active
- **WHEN** a member creates an account with, in `supportedAssets`, another wallet's custom asset, a global asset W has not enabled, a disabled wallet asset, or an enabled asset whose global asset is retired
- **THEN** the response is `404` with `SupportedAssetNotFound` naming the asset, and nothing is created

#### Scenario: Account limit
- **GIVEN** W has 1000 non-system `Expense` accounts
- **WHEN** a member creates another `Expense` account
- **THEN** the response is `409` with `AccountLimitReached`

### Requirement: Update an account
`PUT /api/accounts/{accountId}` (wallet route) SHALL replace `{ folder?, name,
supportedAssets, icon?, tags }` of an account of the current wallet and return
it with `200`. The type is not part of the body. An account that changes folder goes last in
the new folder and the old folder is renumbered. Assets already in `supportedAssets` may
stay even when retired or disabled since; assets added must be active wallet assets.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`;
`AccountNotFound` (NotFound, 404); `AccountFolderNotFound`; `SupportedAssetNotFound`;
`AccountNameTaken`; `SystemAccountReadOnly`.

#### Scenario: Member edits an account
- **WHEN** a member updates «Mono Black» with the name «Mono Black (UAH)», `supportedAssets` [UAH] and the tag `bank: mono`
- **THEN** the response is `200` with those values and the same folder and `idx`

#### Scenario: Retired supported asset may stay
- **GIVEN** «Mono Black» supports USD and GBP, USD has been retired since and GBP disabled in W, and EUR is enabled
- **WHEN** a member updates «Mono Black» keeping USD and GBP and adding EUR
- **THEN** the update succeeds

#### Scenario: Disabled asset cannot be added
- **GIVEN** GBP is disabled in W
- **WHEN** a member updates «Mono Black» adding GBP
- **THEN** the response is `404` with `SupportedAssetNotFound` naming GBP, and nothing changes

#### Scenario: Another wallet's account is not found
- **WHEN** a member of W updates, moves, retires or reactivates an account of X, or an unknown id
- **THEN** the response is `404` with `AccountNotFound`

### Requirement: Move and reorder an account
`POST /api/accounts/{accountId}/move` (wallet route) SHALL move an account of the current
wallet to `{ folder?, index }` — a folder of its tree or the top level, at position `index`
among that folder's accounts (an index past the end places it last) — renumber the old and
new folder and return the account with `200`.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`
naming `index` when it is negative; `AccountNotFound`; `AccountFolderNotFound`;
`SystemAccountReadOnly`.

#### Scenario: Reorder within a folder
- **GIVEN** «Банки» holds «Mono Black» (0), «Mono White» (1), «Privat» (2)
- **WHEN** a member moves «Privat» to «Банки» at index 0
- **THEN** the order is «Privat», «Mono Black», «Mono White»

#### Scenario: Move into another folder
- **WHEN** a member moves «Mono White» to «Архів» at index 99
- **THEN** «Mono White» is the last account of «Архів» and «Банки» is renumbered without gaps

#### Scenario: Folder of another tree is refused
- **WHEN** a member moves «Mono Black» into the expense folder «Їжа»
- **THEN** the response is `404` with `AccountFolderNotFound`

### Requirement: Retire and reactivate an account
`POST /api/accounts/{accountId}/retire` and `POST /api/accounts/{accountId}/reactivate`
(wallet routes) SHALL set `isActive` to false or true and return the account with `200`.
A retired account keeps its folder, position and history; there is no delete. Retiring a
retired account or reactivating an active one is a no-op that returns the account.

Authorization: any member of the current wallet. Declared errors: `AccountNotFound`;
`SystemAccountReadOnly` (retire only).

#### Scenario: Member retires and reactivates
- **WHEN** a member retires «Privat», then reactivates it
- **THEN** each response is `200`, with `isActive` false and then true, and «Privat» stays in its folder and position

### Requirement: Account isolation in the database
The `accounts` and `account_assets` tables SHALL have Row-Level Security enabled and forced
with the `wallet_isolation` policy, so a transaction sees and writes only rows of its own
wallet. Accounts SHALL have no hard delete: no endpoint deletes them. An account's folder
SHALL be a folder of the same wallet whose kind matches the account's type, enforced by
the database, which also refuses deleting a folder that holds accounts. A wallet SHALL
have at most one account per system role, enforced by the database.

#### Scenario: Other wallets' accounts are invisible to SQL
- **WHEN** a transaction in W selects all rows of `accounts` and `account_assets` while X has accounts
- **THEN** it gets W's rows only

#### Scenario: Cross-wallet writes and deletes are refused
- **WHEN** a transaction in W inserts an account with X's `wallet_id`, or updates or deletes X's rows
- **THEN** the database refuses the insert and changes no rows of X

#### Scenario: Folder of the wrong kind is refused by the database
- **WHEN** a transaction in W inserts an `Expense` account whose `folder_id` is W's accounts folder
- **THEN** the database refuses it

#### Scenario: Second system account of a role is refused
- **WHEN** a transaction in W inserts another account with role `Opening`
- **THEN** the database refuses it

### Requirement: Accounts screen
The «Рахунки» destination (`/accounts`) SHALL show the tree of `Accounts` folders, and the
«Категорії» destination SHALL have the tabs «Доходи» (`/categories/income`) and «Витрати»
(`/categories/expenses`, see the mockup snapshots in `design/accounts/` and `design/shell/`);
`/categories` opens «Доходи». Each of these three trees shows the folders of its kind and, inside
each folder after its subfolders, its accounts, each with its name, type (on «Рахунки»,
for `Liability` and `Equity`), its current balance per asset (non-zero balances, in wallet asset
order; supported asset tickers when it has none) and a link to its account page; the whole
row opens the account page. On «Доходи» the balances of `Income`
categories are shown with the opposite sign, so earned income reads positive and a refund of
income negative; the API and the postings of an entry keep the signs of the ledger. «Рахунки» has «Нова папка» and
«Новий рахунок», each «Категорії» tab «Нова папка» and «Нова категорія»; a folder's menu gains «Новий
рахунок тут» («Нова категорія тут»); an account's menu has
«Редагувати», «Перемістити…» and «Архівувати» or «Відновити». Accounts are reordered and moved
between folders of the same tree by drag & drop on wide layouts and through «Перемістити…»
everywhere. Retired accounts are hidden unless «Показати архівні» is on, and are then shown
dimmed with «В архіві». «Рахунки» ends with a read-only «Системні рахунки» block listing
the three system accounts by localized role name. The selected «Категорії» tab is part of the URL.
The account page's back link returns to the tree the account belongs to.

The account dialog has «Назва», «Тип» («Рахунки», creation only: «Актив» or
«Зобов'язання»; `Equity` accounts are created through the API only), «Папка», «Валюти й активи» (ordered, picked from the active wallet assets in wallet order, shown by their display names and tickers; empty means any),
and «Теги». Server errors are shown by code: `AccountNameTaken` under «Назва»,
`SupportedAssetNotFound` under «Валюти й активи», the others as a toast after which the
tree reloads. Each tree keeps loading, empty and error states and works on wide and
phone layouts.

#### Scenario: Empty tab
- **WHEN** a member of a new wallet opens «Категорії» → «Витрати»
- **THEN** the empty state «Категорій витрат ще немає» offers «Нова категорія» and «Нова папка»

#### Scenario: Member creates an account in a folder
- **WHEN** a member chooses «Новий рахунок тут» on «Банки», enters «Mono Black», picks UAH and USD and saves
- **THEN** the dialog closes, a toast confirms it, and «Mono Black» shows inside «Банки» with «UAH · USD»

#### Scenario: Taken name is shown on the field
- **WHEN** a member creates an account «mono black» on «Рахунки» while «Mono Black» exists
- **THEN** the dialog stays open with «Рахунок з такою назвою вже є.» under «Назва»

#### Scenario: Member moves an account by drag & drop and by dialog
- **WHEN** a member drags «Privat» onto «Архів», then chooses «Перемістити…» on «Mono White», picks «Верхній рівень» and position first
- **THEN** «Privat» is inside «Архів», «Mono White» is the first top-level account, and both survive a reload

#### Scenario: Retired accounts are hidden by default
- **WHEN** a member retires «Privat»
- **THEN** it disappears from the tree, and appears dimmed with «В архіві» after turning on «Показати архівні», where «Відновити» brings it back

#### Scenario: System accounts are read-only
- **WHEN** a member opens «Рахунки» in a new wallet
- **THEN** «Системні рахунки» lists «Конвертація», «Початкові залишки» and «Нерозібране» without menus

#### Scenario: Folder with accounts cannot be deleted
- **WHEN** a member chooses «Видалити» on a folder that holds accounts
- **THEN** the dialog explains that the folder must be emptied first and offers no delete

#### Scenario: Balances next to accounts
- **GIVEN** Mono Black has 4 189,26 UAH and 120 USD, and Privat has no postings
- **WHEN** a member opens «Рахунки»
- **THEN** Mono Black shows «4 189,26 ₴ · 120,00 $», Privat shows its supported tickers, and choosing Mono Black opens its account page

#### Scenario: Category tab is part of the URL
- **WHEN** a member opens «Категорії», switches to «Витрати» and reloads the page
- **THEN** the «Витрати» tab is still selected at `/categories/expenses`

#### Scenario: Back from a category returns to its tab
- **WHEN** a member opens the category «Продукти» from «Категорії» → «Витрати» and presses back
- **THEN** they are on «Категорії» → «Витрати»

#### Scenario: Subjects tab is part of the URL
- **WHEN** a member opens «Об'єкти» and reloads the page
- **THEN** «Об'єкти» is still shown, now as its own destination at `/subjects`

#### Scenario: Income reads positive
- **GIVEN** the category «Зарплата» has a ledger balance of −412 000,00 UAH
- **WHEN** a member opens «Категорії» → «Доходи»
- **THEN** «Зарплата» shows «412 000,00 ₴» without a minus

### Requirement: Account icon in the UI
The account and category dialogs SHALL have «Іконка», which opens the icon picker with the
purpose `Accounts` for `Asset`, `Liability` and `Equity` accounts and `Categories` for
`Income` and `Expense` accounts (see `icons-library`). Wherever the web app shows an account
or a category with its type glyph (the trees and the account page header), it SHALL show the account's icon instead when it has
one. Selects and the register show no marker and stay as they are. `IconNotFound` is
shown under «Іконка».

#### Scenario: Member gives a category an icon
- **WHEN** a member edits the category «Продукти», picks an icon in «Іконка» and saves
- **THEN** «Продукти» shows that icon in «Категорії» → «Витрати» and on its account page

#### Scenario: Account without an icon
- **WHEN** a member opens «Рахунки» with the account «Privat» that has no icon
- **THEN** «Privat» shows its type glyph as before

### Requirement: Tag filter on accounts and categories
«Рахунки» and both «Категорії» tabs SHALL have the tag filter control (see `wallets-tags`), fed
by the keys of accounts. The filter works on the loaded tree: it shows the accounts that have
the tag and the folders on their path (expanded), hides everything else, and hides «Системні
рахунки». «Показати архівні» still decides whether retired matches are shown. With no match the
tree shows «Немає рахунків з цим тегом» («Немає категорій з цим тегом») with «Скинути фільтр».
Each account row shows its tags, each applying itself as the filter when clicked; the account
page shows the account's tags the same way.

#### Scenario: Filter keeps the folder path
- **GIVEN** «Mono Black» tagged `bank=mono` inside «Банки» › «Картки», and «Готівка» at the top level without tags
- **WHEN** a member opens «Рахунки» with `?tag=bank=mono`
- **THEN** the tree shows «Банки», «Картки» and «Mono Black», and not «Готівка» or «Системні рахунки»

### Requirement: Accounts screen on a date
«Рахунки» SHALL have a date «Станом на», today by default, per the approved mockups (`design/analytics-groupings/`). It is
kept in the address as `date=YYYY-MM-DD`, nothing meaning now. A later date than today in the wallet's zone cannot be chosen, and
such a date, today itself or an invalid one is dropped from the address.

On a past date the balances of the accounts, their values in the reporting currency, the sums of the folders and the
net worth with what is not counted SHALL be those at the end of that day in the wallet's zone, at the prices known then
(`at` of **Balances** in `wallets-entries` and of **Valuation** in `wallets-prices`). Names, folders and order are the present ones.
An archived account with a balance on that date SHALL be shown, marked «В архіві», also without «Показати архівні», so that the rows
add up to the net worth.

The screen SHALL say above the tree that it shows a past date, name the date, and offer «Повернутися до сьогодні»; this is not told by colour
alone. While a date loads the figures of another date SHALL NOT be shown under it. A failure is shown in place of the figures with a retry,
and the date can still be changed.

A link to an account page keeps the date. «Категорії» and «Об'єкти» have no date.

#### Scenario: Balances of a past date
- **GIVEN** Mono Black had 5 000 UAH at the end of 30 November and has 4 189,26 UAH now
- **WHEN** a member opens «Рахунки» and chooses 30 November
- **THEN** Mono Black shows 5 000,00 ₴, the screen says «Станом на 30.11.2026», and after «Повернутися до сьогодні» it shows 4 189,26 ₴

#### Scenario: Net worth at the prices of the date
- **GIVEN** Bank USD holds 1 000 USD since October, 1 USD was 41 UAH at the end of 31 October and is 42 UAH now
- **WHEN** a member chooses 31 October
- **THEN** Bank USD shows ≈ 41 000 ₴ and the net worth counts it so

#### Scenario: Date in a link
- **WHEN** a member opens `/accounts?date=2026-11-30` and reloads
- **THEN** the balances are those of 30 November

#### Scenario: Date that cannot be shown
- **GIVEN** it is 20 December 2026
- **WHEN** a member opens `/accounts?date=2027-01-01`, and then `/accounts?date=abc`
- **THEN** the current balances are shown and `date` is gone from the address

#### Scenario: Account archived since
- **GIVEN** Privat had 900 UAH on 30 November and was emptied and archived in December
- **WHEN** a member chooses 30 November without «Показати архівні»
- **THEN** Privat is in the tree with 900,00 ₴ and «В архіві»

#### Scenario: To the account and back
- **WHEN** a member chooses 30 November, opens Mono Black and goes back
- **THEN** the account page shows the balance on 30 November, and «Рахунки» is still on that date
