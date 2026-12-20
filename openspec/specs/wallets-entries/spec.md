# wallets-entries Specification

## Purpose

The double-entry ledger of a wallet in the `wallets` module: entries with N postings balanced per asset, written through the full API or the simple spending, income, transfer and exchange forms, versioned with optimistic concurrency and kept as history after edits and deletes; balances and the account register derived from current postings; Row-Level Security on `entries`, `postings` and `entry_versions`; and the «Події» screen, the entry dialog, the entry page and the account page of the web app.

## Requirements

### Requirement: Entry fields and validation
An `Entry` ([domain-model.md](../../../../project/architecture/domain-model.md#entry)) SHALL
have `id`, `version` (starting at 1), `datetime` (an instant, stored and sent in UTC; it is
shown and grouped into days in the wallet's zone), `description` (or null), `kind` (`Spending` | `Income` | `Transfer` |
`Exchange` | `Opening` | `Other`, or null), `tags`, `updatedBy`, `updatedAt` and an ordered list of `postings`. A posting SHALL have
`account`, `asset`, `amount` (a signed decimal sent as a JSON string), `subject` (a `SubjectId`
or null) and `tags`. The API
SHALL NOT expose the wallet. `kind` is a hint for the UI and SHALL NOT change how an entry is
validated.

| Field | Rule |
| --- | --- |
| `description` | null or 1–500 characters after trimming (blank becomes null) |
| `tags` | entry and each posting: at most 20; key and value 1–50 characters after trimming; keys unique |
| `postings` | 2–100 |
| `amount` | non-zero; at most 38 significant digits and 18 decimal places |

Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (Invalid, 400). The postings of an entry SHALL sum to exactly zero for each
asset; otherwise the request fails with `EntryUnbalanced` (Invalid, 400), whose details list
every unbalanced asset with its sum.

#### Scenario: Invalid fields are reported together
- **WHEN** a member creates an entry with one posting, a zero amount in it and a 501-character description
- **THEN** the response is `400` with `ValidationFailed` naming `postings`, `postings[0].amount` and `description`, and nothing is created

#### Scenario: Unbalanced entry is refused
- **WHEN** a member creates an entry with Mono Black −810.74 UAH and Groceries +800 UAH
- **THEN** the response is `400` with `EntryUnbalanced` listing UAH with sum −10.74, and nothing is created

#### Scenario: Multi-asset entry balances per asset
- **WHEN** a member creates an entry with Bank UAH −41 000 UAH, Conversion +41 000 UAH, Conversion −1 000 USD and Bank USD +1 000 USD
- **THEN** the entry is created with four postings in that order

#### Scenario: Posting carries a subject
- **WHEN** a member creates an entry with Deposit Mar +157.41 UAH and Income:Interest −157.41 UAH with the subject «Депозит Mono березень» on the interest posting
- **THEN** the entry is created and only its second posting has that subject

### Requirement: Posting references
Every posting's `account` SHALL be an account of the current wallet (`EntryAccountNotFound`,
NotFound, 404) and its `asset` an active wallet asset with an active catalogue asset
(`EntryAssetNotEnabled`, Conflict, 409). When the account restricts `supportedAssets`, the
asset SHALL be one of them (`EntryAssetNotSupported`, Conflict, 409). The account SHALL be
active (`EntryAccountRetired`, Conflict, 409). System accounts accept any enabled asset.
A posting's `subject`, when set, SHALL be a subject of the current wallet
(`EntrySubjectNotFound`, NotFound, 404) that is active (`EntrySubjectRetired`, Conflict, 409).

An update SHALL keep accepting a posting whose account and asset pair was already in the
version it replaces, even if the account was retired, the asset disabled or dropped from the
account's supported assets since, and a subject that was already on a posting of that version
even if it was retired since: history that was valid when written stays editable.

#### Scenario: Account of another wallet
- **WHEN** a member of W creates an entry with a posting on an account of wallet X
- **THEN** the response is `404` with `EntryAccountNotFound`, and nothing is created

#### Scenario: Disabled asset is refused
- **WHEN** a member creates an entry in USD while USD is disabled in the wallet
- **THEN** the response is `409` with `EntryAssetNotEnabled`

#### Scenario: Unsupported asset is refused
- **WHEN** a member posts EUR to Mono Black, whose supported assets are UAH and USD
- **THEN** the response is `409` with `EntryAssetNotSupported`

#### Scenario: Retired account stays editable in an old entry
- **GIVEN** an entry with a posting on Privat in UAH, after which Privat was retired
- **WHEN** a member changes the entry's description and amounts, keeping the Privat UAH posting
- **THEN** the update succeeds; a new entry posting to Privat is refused with `EntryAccountRetired`

#### Scenario: Subject of another wallet
- **WHEN** a member of W creates an entry with a posting whose subject belongs to wallet X
- **THEN** the response is `404` with `EntrySubjectNotFound`, and nothing is created

#### Scenario: Retired subject stays editable in an old entry
- **GIVEN** an entry with the subject «Авто» on a posting, after which «Авто» was retired
- **WHEN** a member changes the entry's amounts, keeping «Авто» on the posting
- **THEN** the update succeeds; a new entry with «Авто» is refused with `EntrySubjectRetired`

### Requirement: Create an entry
`POST /api/entries` (wallet route) SHALL create an entry with version 1, `updatedBy` the caller and `updatedAt` now, store its postings in the order given, and return
it (`201`).

#### Scenario: Member records a spending with the full form
- **WHEN** a member posts Mono Black −810.74 UAH and Groceries +810.74 UAH with kind `Spending`
- **THEN** the response is `201` with version 1, both postings, and the caller as `updatedBy`

### Requirement: Simple forms
`POST /api/entries/simple` and `PUT /api/entries/{entryId}/simple` SHALL accept the header
(`datetime`, `description`, `tags`) and one form, discriminated by `kind`, and store
the postings the server derives from it. The amounts in a form are positive; the entry's
`kind` is the form's kind. Every form takes an optional `subject`, which the server puts on
the postings marked «s» below and on no other posting.

| Form | Fields | Postings |
| --- | --- | --- |
| `Spending` | `account`, `category`, `asset`, `amount`, `subject?` | account −amount; category +amount «s» |
| `Income` | `account`, `category`, `asset`, `amount`, `subject?` | category −amount «s»; account +amount |
| `Transfer` | `from`, `to`, `asset`, `amount`, `fee?`, `subject?` | from −(amount + fee) «s»; to +amount «s»; fee category +fee «s» |
| `Exchange` | `from { account, asset, amount }`, `to { account, asset, amount }`, `fee?`, `subject?` | from −(amount + fee) of its asset «s»; Conversion +amount of it; Conversion −to.amount of the to asset; to +to.amount «s»; fee category +fee of the from asset «s» |

A `fee` is `{ category, amount }` in the asset leaving the `from` account, charged on top of
the amount. `account`, `from` and `to` SHALL be accounts of type `Asset`, `Liability` or
`Equity` without a system role; a spending's and a fee's `category` SHALL be an `Expense`
account and an income's an `Income` account (`EntryFormAccountMismatch`, Invalid, 400, naming
the field). A transfer's `from` and `to` SHALL differ, and an exchange's two assets SHALL
differ (`ValidationFailed`). The derived postings then pass every rule of the full API.

#### Scenario: Spending through the simple form
- **WHEN** a member posts a `Spending` form with Mono Black, Groceries, UAH and 810.74
- **THEN** the entry has kind `Spending` and the postings Mono Black −810.74 UAH, Groceries +810.74 UAH

#### Scenario: Exchange with a fee
- **WHEN** a member posts an `Exchange` form from Bank UAH 91 800 UAH to Bank USD 2 000 USD with a fee of 100 UAH to Fees
- **THEN** the postings are Bank UAH −91 900 UAH, Conversion +91 800 UAH, Conversion −2 000 USD, Bank USD +2 000 USD and Fees +100 UAH

#### Scenario: Category of the wrong type
- **WHEN** a member posts a `Spending` form whose category is an `Income` account
- **THEN** the response is `400` with `EntryFormAccountMismatch` naming `category`

#### Scenario: Subject on a spending goes to the category
- **WHEN** a member posts a `Spending` form with Mono Black, Utilities, UAH, 1 200 and the subject «Квартира»
- **THEN** Utilities +1 200 UAH has the subject «Квартира» and Mono Black −1 200 UAH has none

#### Scenario: Subject on an exchange skips the conversion legs
- **WHEN** a member posts an `Exchange` form from Mono White 31 956 UAH to Mono Savings 30 U992 with the subject «ОВДП 238992»
- **THEN** Mono White −31 956 UAH and Mono Savings +30 U992 have the subject, and both `Conversion` postings have none

### Requirement: Read entries
`GET /api/entries/{entryId}` SHALL return the current version of an entry of the current
wallet. `GET /api/entries` SHALL return the wallet's entries newest first (by `datetime`, then
id) as a two-way keyset page (`limit` 1–100, default 50; `cursor`), filtered by the ledger
filter (see `wallets-ledger-filter`) when its parameters are given. An unknown entry, a deleted
one or one of another wallet SHALL be `EntryNotFound` (NotFound, 404).

#### Scenario: Entries are listed newest first across pages
- **GIVEN** 51 entries with distinct datetimes
- **WHEN** a member reads `GET /api/entries`, then follows `next`, then `prev` from the second page
- **THEN** the first page has the 50 newest, the second the oldest one and no `next`, and `prev` returns the first page again

#### Scenario: Entry of another wallet is not found
- **WHEN** a member of W reads an entry of wallet X
- **THEN** the response is `404` with `EntryNotFound`

### Requirement: Update an entry
`PUT /api/entries/{entryId}` SHALL take the full body plus the `version` the client edited.
When it matches the current version, the server SHALL store the current version in the
entry's history, replace the header and all postings with the body's, increase the version by
one and set `updatedBy` and `updatedAt`, atomically, and return the entry (`200`). A
different `version` SHALL fail with `EntryVersionConflict` (Conflict, 409) carrying the
current version, and nothing changes.
An unknown or foreign entry is `EntryNotFound` before the body's references are checked.

#### Scenario: Update writes a new version
- **GIVEN** an entry at version 1 with Mono Black −810.74 UAH and Groceries +810.74 UAH
- **WHEN** a member updates it with version 1 to −900 / +900 and a new description
- **THEN** the entry is at version 2 with the new postings, and its history holds version 1 as it was

#### Scenario: Stale version is refused
- **GIVEN** an entry at version 2
- **WHEN** a member updates it with version 1
- **THEN** the response is `409` with `EntryVersionConflict` carrying version 2, and nothing changes

### Requirement: Delete an entry
`DELETE /api/entries/{entryId}?version=<n>` SHALL, when `n` is the current version, move the
current version into the history, add a deletion marker (version n + 1, `deleted`, the caller
and the time) and remove the entry and its postings from the ledger (`204`). A different
version SHALL fail with `EntryVersionConflict`. A deleted entry returns
only when the merge that deleted it is undone (`wallets-unsorted`): it is then restored under its id with
the version after the deletion marker, and the marker stays in its history.

#### Scenario: Deleted entry leaves the ledger
- **WHEN** a member deletes an entry at its current version
- **THEN** reading it is `404`, its postings no longer count in balances or registers, and its history ends with the deletion marker

#### Scenario: Entry restored by undoing a merge
- **GIVEN** an entry at version 1 that a merge deleted (marker version 2)
- **WHEN** the merge is undone
- **THEN** reading the entry gives version 3 with the contents of version 1, and its history holds versions 3, 2 (the deletion) and 1

### Requirement: Entry history
`GET /api/entries/{entryId}/versions` SHALL return every version of an entry of the current
wallet, newest first: the current one (if not deleted), each superseded version with its
header and postings as they were, `updatedBy` and `updatedAt`, and the deletion marker if the
entry was deleted. An id with no versions in the wallet is `EntryNotFound`.

#### Scenario: History after two edits
- **GIVEN** an entry created and then updated twice
- **WHEN** a member reads its versions
- **THEN** versions 3, 2 and 1 are listed, each with its own postings and author

#### Scenario: History of a deleted entry
- **GIVEN** an entry at version 2 that was deleted
- **WHEN** a member reads its versions
- **THEN** the list starts with the deletion marker (version 3), then versions 2 and 1

### Requirement: Balances
`GET /api/balances?at=<instant>&account=<id>` (both optional; `at` defaults to now) SHALL
return, for the current wallet, the sum of current postings with `datetime <= at` per account
and asset, leaving out zero sums, as a list of `{ account, asset, amount }`; `account`
restricts it to one account (an unknown or foreign account is `AccountNotFound`). A balance is
always computed from postings.

#### Scenario: Balance at a date
- **GIVEN** Mono Black has +5 000 UAH on 1 March and −810.74 UAH on 10 March
- **WHEN** a member reads balances at 5 March and at 31 March
- **THEN** Mono Black has 5 000 UAH, then 4 189.26 UAH

#### Scenario: Zero balances are left out
- **GIVEN** an account whose USD postings sum to zero
- **WHEN** a member reads balances
- **THEN** the account has no USD row

### Requirement: Account register
`GET /api/accounts/{accountId}/postings` SHALL return the postings of an account of the current
wallet newest first (by `datetime`, entry id, then position in the entry) as a two-way keyset
page (`limit` 1–100, default 50; `cursor`), filtered by the ledger filter when its parameters
are given. Each row SHALL carry the entry's id, version, datetime, description, kind and
tags (`entryTags`), the posting's position, asset, amount, subject and tags, the other accounts
of the entry, and `balance`: the account's balance in that asset right after the posting. An
unknown or foreign account is `AccountNotFound`.

#### Scenario: Running balance
- **GIVEN** Mono Black has +5 000 UAH, then −810.74 UAH, then −100 UAH
- **WHEN** a member reads its register
- **THEN** the rows, newest first, have balances 4 089.26, 4 189.26 and 5 000 UAH

#### Scenario: Same account twice in one entry
- **GIVEN** an exchange with two postings on one multi-currency account
- **WHEN** a member reads that account's register
- **THEN** both postings are rows, each with the balance of its own asset, and paging with a limit of 1 returns each of them exactly once

### Requirement: Entries isolation in the database
The `entries`, `postings` and `entry_versions` tables SHALL have Row-Level Security enabled
and forced with the `wallet_isolation` policy. Postings SHALL reference their entry, their
account and their asset in the same wallet by foreign keys; the asset is a wallet asset, active or disabled.

#### Scenario: Other wallets' entries are invisible
- **WHEN** a transaction for wallet W selects from `entries`, `postings` and `entry_versions` without a filter
- **THEN** it sees only W's rows, and inserting a row for wallet X is refused

### Requirement: Entries screen
The web app SHALL have the destination «Операції» (`/entries`): the wallet's entries newest first, grouped by
day in the wallet's zone, each row showing the description or the kind, the accounts involved
and the amounts, with «Показати ще» for the next page. A row opens the entry page. The empty
state offers «Нова операція».

#### Scenario: Empty wallet
- **WHEN** a member of a new wallet opens «Операції»
- **THEN** the empty state «Операцій ще немає» offers «Нова операція»

### Requirement: Entry dialog
«Нова операція» SHALL open a dialog with the tabs «Витрата», «Дохід», «Переказ», «Обмін» and
«Розширена». The first four post the simple forms; account pickers offer active accounts of
the tree the form needs, asset pickers the account's supported assets (or all enabled assets),
and the date and time default to now in the wallet's zone, and the time
entered is read in the wallet's zone. Each simple tab has an optional
«Об'єкт» picker of the active subjects. «Розширена» edits any number of
postings (account, asset, signed amount, optional subject, tags) and shows the sum per asset live, with saving
disabled while an asset is unbalanced. Each posting there is a block, the same on every width: the account
(the widest field) with remove at the end of its line, then the subject on its own line, then the
asset (wide enough for a 12-character ticker such as an ISIN) and the amount, then the posting's
tags as an input with the placeholder «Теги»; the account and subject pickers are wide enough to
read their choice. The sum per asset appears once a posting has an amount; before that
the line is not shown. Editing an entry opens the simple tab of its kind when
its postings have that form's shape and its subjects sit exactly on that form's «s» postings
(one subject on all of them, or none), the prefilled simple tabs for an entry on `Unsorted` (see
«Completing an unsorted entry»), and «Розширена» otherwise; a retired subject already on
the entry stays selectable there. Server errors are shown by
code on the field they name; `EntryVersionConflict` explains that the entry changed and
reloads it.

#### Scenario: Member records a spending
- **WHEN** a member opens «Нова операція», keeps «Витрата», picks Mono Black, Groceries, enters 810,74 and saves
- **THEN** the dialog closes, a toast confirms it and the spending is first in «Операції»

#### Scenario: Live balance check
- **WHEN** a member adds −100 UAH and +90 UAH on «Розширена»
- **THEN** the dialog shows UAH unbalanced by −10 and saving is disabled until it is zero

#### Scenario: Member records a spending on a subject
- **WHEN** a member records a spending on Utilities and picks «Квартира» in «Об'єкт»
- **THEN** the entry page shows «Квартира» on the Utilities posting

#### Scenario: Advanced tab reads its postings
- **WHEN** a member opens «Розширена» at 1024 px and picks «[B] MonoBank › [B] Mono Black», the subject «Квартира на Оболоні, 2 кімнати» and the asset UA4000917755 on the first posting
- **THEN** all three choices are readable, the tags input reads «Теги», and «Баланс за активами» is not shown until an amount is entered

### Requirement: Entry page
The entry page SHALL show the header, the postings with accounts, amounts and subjects (each a
link to its subject page), and the history
of versions (each expandable to its postings), with «Редагувати» and «Видалити» (confirmed).
After delete the member returns to «Операції».

#### Scenario: Member deletes an entry
- **WHEN** a member chooses «Видалити» on an entry page and confirms
- **THEN** a toast confirms it, the member is on «Операції» and the entry is gone

### Requirement: Account page
Opening an account from «Рахунки» SHALL show the account page: its name and type, the balance
per asset at a date (today by default), and the register newest first with the running
balance per row, «Фільтри» (see «Filters on the account page») and «Показати ще». A register row
opens its entry and shows its date with the year when it is not the current one («26.11.2025
14:32», «26.11 14:32» this year). The page of an `Income` category shows its balance, register
amounts and running balances with the opposite sign, as «Доходи» does.

The date of the balance SHALL be kept in the address as `date=YYYY-MM-DD`, nothing meaning today; an invalid one is dropped from it. It does
not filter the register. The link back to «Рахунки» SHALL keep a past date, the links back to «Категорії» do not.

#### Scenario: Balance at an earlier date
- **WHEN** a member opens Mono Black and sets the date to 5 March
- **THEN** the balances show the sums up to the end of 5 March in the wallet's zone

#### Scenario: Register date of an earlier year
- **GIVEN** today is 3 December 2026 and Mono Black has entries on 26 November 2026 at 14:32 and 26 November 2025 at 09:10
- **WHEN** a member opens Mono Black
- **THEN** the rows read «26.11 14:32» and «26.11.2025 09:10»

#### Scenario: Date of the balance survives a reload
- **WHEN** a member opens Mono Black, sets the date to 5 March, adds a filter to the register and reloads
- **THEN** the balances are still those of 5 March and the register is still filtered

### Requirement: Ledger filter on entries and the register
On the entries list an entry SHALL be returned when it matches the ledger filter. On the register
a row SHALL be returned when its entry matches the filter; in addition, when assets or an amount
are set, the row's own posting SHALL meet them, so the register of a multi-currency account
filtered by USD shows only its USD rows. Ordering, page size and two-way cursors SHALL work as
without the filter, and a cursor SHALL only be followed with the filter it was issued for (a
cursor from a different filter may skip or repeat rows, but never returns a row that does not
match). On the register `balance` SHALL stay the account's balance in that asset right after the
posting, computed over all its postings, not only the matching ones.

#### Scenario: Filtered pages
- **GIVEN** 60 entries tagged `trip=lviv` among 200
- **WHEN** a member reads `GET /api/entries?tag=trip=lviv` and follows `next` with the same filter
- **THEN** the pages hold the 60 matching entries newest first, each exactly once

#### Scenario: Register balance ignores the filter
- **GIVEN** Mono Black has +5 000 UAH (no tags), then −810.74 UAH tagged `trip=lviv`, then −100 UAH (no tags)
- **WHEN** a member reads its register with `tag=trip`
- **THEN** the only row is −810.74 UAH with balance 4 189.26

#### Scenario: Register filtered by the other side
- **GIVEN** Mono Black paid Електроніка 32 000 UAH and Продукти 800 UAH
- **WHEN** a member reads the Mono Black register with `category=<Електроніка>`
- **THEN** the only row is −32 000 UAH

#### Scenario: Register filtered by asset
- **GIVEN** an exchange on the multi-currency account Bank with −41 000 UAH and +1 000 USD
- **WHEN** a member reads the Bank register with `asset=<USD>`
- **THEN** the only row is +1 000 USD

### Requirement: Filters on «Операції»
«Операції» SHALL have the filter panel (see `wallets-ledger-filter`) with every section. When
the page is at least 1176 px wide, the panel is a column of 272 px at the start of the page, beside
the toolbar, the active-filter row and the list. Below that, the toolbar's filter zone has
«Фільтри» with the number of active values, which opens the panel in a side sheet (from 768 px of
window) or a bottom sheet (on the phone) with «Готово»; changes apply while the sheet is open. The
tag filter control is not shown separately: tags are a section of the panel. With a filter on and
no match, the empty state reads «Немає операцій за цими фільтрами» with «Скинути фільтри».

Rows of «Операції» show the entry's tags and, while a tag filter is on, the matching posting tag
with «на русі «<account>»» when the match came from a posting. Each tag on a row applies itself
as a tag filter when clicked, added to the filters already on.

#### Scenario: Electronics from the Mono cards
- **WHEN** a member opens «Операції» at 2000 px, checks the folder «MonoBank» in «Рахунки» and «Електроніка» in «Категорії»
- **THEN** only electronics bought from the Mono cards are listed, with the chips «Рахунки: MonoBank» and «Категорія: Електроніка»

#### Scenario: Filters on a laptop
- **WHEN** a member opens «Операції» at 1280 px with the side bar open
- **THEN** there is no filter column, and «Фільтри» in the toolbar opens the panel in a side sheet

#### Scenario: Filters on the phone
- **WHEN** a member taps «Фільтри» on «Операції» at 375 px, picks «Цей місяць» and taps «Готово»
- **THEN** the bottom sheet closes, the list shows this month's entries, and «Фільтри» shows 1

#### Scenario: Filtered list with no match
- **WHEN** a member opens «Операції» with `?tag=trip=nowhere`
- **THEN** the empty state «Немає операцій за цими фільтрами» offers «Скинути фільтри», which clears the filters and the address

### Requirement: Filters on the account page
The account page's register SHALL have «Фільтри» above it, with the number of active values, that
opens the filter panel in a side sheet (a bottom sheet on the phone) with every section, as on
«Операції». Active values show as chips above the register and live in the
page's address. Register rows show the entry's and the posting's tags, each marked «операція» or
«рух»; each applies itself as a tag filter of the register when clicked. With a filter on and no
match, the register reads «Немає рухів за цими фільтрами» with «Скинути фільтри».

#### Scenario: Register of Mono Black filtered by category
- **WHEN** a member opens Mono Black, opens «Фільтри» and checks «Електроніка» in «Категорії»
- **THEN** the register lists only the electronics purchases with their running balances, and the chip «Категорія: Електроніка» shows above it

### Requirement: Entries linked to holding payments
An entry SHALL be linkable to a holding payment part (`wallets-holdings`). Linking and unlinking
SHALL each write a new version of the entry by the caller, kept in its history like any update. A
linked or recorded entry stays an ordinary entry: it can be edited and deleted, and deleting it
makes the part `Due` again.

#### Scenario: Linking leaves history
- **GIVEN** an imported entry at version 1 with «Mono Black» +1 657.00 UAH and «Нерозібрані» −1 657.00 UAH
- **WHEN** a member links it to a coupon part and later reopens that part
- **THEN** its history holds version 1 as imported, version 2 with «Купони» and the subject, and version 3 with «Нерозібрані» again, each by that member

#### Scenario: Deleting a linked entry frees the part
- **GIVEN** an entry linked to a coupon part
- **WHEN** a member deletes the entry
- **THEN** the part is `Due` again

### Requirement: Postings share their entry's date
Every stored posting SHALL have the date and time of its entry, and the database SHALL refuse a posting with another
one. Changing the entry's date SHALL change its postings'.

#### Scenario: Posting with another date
- **WHEN** a posting is inserted with a date and time other than its entry's
- **THEN** the database refuses the row

#### Scenario: Entry moved to another day
- **WHEN** a member moves an entry from 2026-11-30 to 2026-12-01
- **THEN** balances, the register and the category totals count it on 2026-12-01

### Requirement: Completing an unsorted entry
Editing an entry of exactly two postings without tags, one on `Unsorted` and one on an `Asset` or
`Liability` account, SHALL open the dialog on the simple tabs with the known side filled in: money out
on «Витрата» (also the source of «Переказ» and «Обмін»), money in on «Дохід» (also the target of both),
with the missing account or category empty and required. Saving replaces the posting on `Unsorted`.

#### Scenario: Spending without a category
- **GIVEN** «Mono Black» −500 UAH against `Unsorted`
- **WHEN** a member presses «Завершити», picks «Подарунки» and saves
- **THEN** the entry is a `Spending` at version 2 with «Mono Black» −500 UAH and «Подарунки» +500 UAH

#### Scenario: Bond purchase seen as a debit
- **GIVEN** «Mono White» −31 956 UAH against `Unsorted`
- **WHEN** a member opens «Обмін», where the source is filled in, enters «Mono Savings» 30 U992 and saves
- **THEN** the entry is an `Exchange` with the postings of that form, and nothing of it is on `Unsorted`

#### Scenario: Entry with a fee
- **GIVEN** an imported entry on `Unsorted` with a fee, so four postings
- **WHEN** a member presses «Завершити»
- **THEN** «Розширена» opens with its postings, where the account of the one on «Нерозібране» can be changed

### Requirement: Merge on the entry page
The page of a merged transfer SHALL say that it was merged from two entries, when, and whether
automatically, and offer «Роз'єднати» (confirmed; the confirmation says that later changes are dropped
when there were any). The address of an entry a merge absorbed SHALL open the merged transfer.

#### Scenario: Member undoes a merge
- **GIVEN** a transfer merged automatically
- **WHEN** a member opens it, presses «Роз'єднати» and confirms
- **THEN** a toast confirms it, and the queue has both entries

#### Scenario: Entry link of an import item
- **GIVEN** an import item whose entry was absorbed by a merge
- **WHEN** a member follows the item's link to its entry
- **THEN** the merged transfer opens

### Requirement: Simple form shape ignores posting order
Wherever the web app asks whether an entry has a simple form's shape (the path and amounts of its
row in «Операції», the tab «Редагувати» opens, the form's «s» postings that carry the subject), it
SHALL match each posting by its account role (holding, `Conversion`, category or fee category),
sign and asset, never by the postings' order. Saving such an entry on its simple tab stores the
form's own order.

#### Scenario: A reordered exchange reads as an exchange
- **GIVEN** an exchange written through the API with the postings Bank UAH −4 100 UAH, Bank USD +100 USD, Conversion +4 100 UAH and Conversion −100 USD, in that order
- **WHEN** a member opens «Операції»
- **THEN** its row shows the path Bank UAH → Bank USD, −4 100,00 ₴ and +100,00 $, as an exchange made with «Обмін» does

#### Scenario: A reordered exchange opens on «Обмін»
- **GIVEN** the exchange of «A reordered exchange reads as an exchange»
- **WHEN** a member presses «Редагувати» on its page
- **THEN** the dialog opens on «Обмін» with Bank UAH 4 100 UAH and Bank USD 100 USD

### Requirement: Entry dialog amounts within the asset's scale
Every amount field of the entry dialog (the simple tabs, the fee and «Розширена») SHALL refuse an
amount with more decimal places than its asset's scale, when the asset has one, with «Не більше
N знаків після коми.» under the field. An amount kept unchanged from the entry being edited is
accepted. The API keeps the wider limit of «Entry fields and validation».

#### Scenario: An amount finer than the asset
- **WHEN** a member enters 12,345 in «Сума» on «Витрата» with UAH (scale 2) and leaves the field
- **THEN** «Не більше 2 знаків після коми.» shows under it and saving is refused

#### Scenario: An older fine amount stays editable
- **GIVEN** an entry written through the API with Wallet ETH −0.123456789 ETH and Swap +0.123456789 ETH, ETH having scale 8
- **WHEN** a member edits only its description on «Розширена» and saves
- **THEN** the entry is saved with its amounts unchanged
