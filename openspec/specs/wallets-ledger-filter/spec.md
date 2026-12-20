# wallets-ledger-filter Specification

## Purpose

The ledger filter of the `wallets` module: one serialisable selection of a wallet's entries — search, period, kind, accounts, categories, assets, subjects, folders, tags and amount — sent as the same query parameters to the API and kept in the web address; its validation, period resolution, folder expansion and matching rules; and the filter panel, column and sheets of the web app. The entries list and the account register use it, and analytics queries and dashboard cards reuse it.

## Requirements

### Requirement: Ledger filter parameters
The ledger filter SHALL be a set of optional query parameters that select entries of the current
wallet. Every list or query that filters the ledger (the entries list, the account register and,
later, analytics) SHALL take these parameters with these names and rules. A parameter marked
«repeated» may appear several times (`account=1&account=2`).

| Parameter | Rule |
| --- | --- |
| `q` | 1–100 characters after trimming |
| `period` | `today`, `this-week`, `this-month`, `last-month`, `last-30-days`, `last-12-months`, `this-year` or `last-year` |
| `from`, `to` | a date `YYYY-MM-DD` with a four-digit year; either may be given alone; `from` ≤ `to`; not together with `period` |
| `kind` | repeated; `Spending`, `Income`, `Transfer`, `Exchange`, `Opening` or `Other` |
| `account`, `category`, `asset`, `subject`, `folder` | repeated ids; at most 50 values each |
| `tag` | repeated, at most 20; `key` or `key=value`, split at the first `=`; key and value 1–50 characters after trimming |
| `amountMin`, `amountMax` | a non-negative decimal with at most 38 significant digits and 18 decimal places; `amountMin` ≤ `amountMax` |

Invalid parameters SHALL be reported together as `ValidationFailed` (Invalid, 400), each naming
its parameter. An id that is not in the current wallet (unknown, of another wallet, retired or
deleted) SHALL NOT be an error: it matches nothing, so a shared link keeps working after an
account is retired.

#### Scenario: Invalid parameters are reported together
- **WHEN** a member reads `GET /api/entries?period=this-month&from=2026-11-01&amountMin=-5`
- **THEN** the response is `400` with `ValidationFailed` naming `from` (with `period`) and `amountMin`

#### Scenario: Unknown account matches nothing
- **WHEN** a member of W reads `GET /api/entries?account=<an account of wallet X>`
- **THEN** the response is `200` with no entries

### Requirement: Ledger filter matching
An entry SHALL match the filter when it meets every dimension the filter sets. Values of one
dimension combine with OR. A posting-level dimension is met when at least one posting of the
entry meets it; different dimensions may be met by different postings of the same entry.

| Dimension | Met when |
| --- | --- |
| search (`q`) | the entry's description contains the text, ignoring case |
| period | the entry's `datetime` is within the period |
| kind | the entry's kind is one of the values; an entry without a kind counts as `Other` |
| accounts (`account`, folders of kind `Accounts`) | a posting is on one of the accounts |
| categories (`category`, folders of kind `Income` or `Expense`) | a posting is on one of the accounts |
| assets (`asset`, folders of kind `Assets`) | a posting is in one of the assets |
| subjects (`subject`, folders of kind `Subjects`) | a posting has one of the subjects |
| tags | the entry or one of its postings has one of the tags (`key` alone: any value) |
| amount | a posting's absolute amount is within `amountMin`–`amountMax` (inclusive); when assets are set, that posting is also in one of them |

The ids in `account` and `category` SHALL NOT be checked for their account type: the dimension
is what the parameter says. Tags are compared exactly, as stored.

#### Scenario: Account and category met by different postings
- **GIVEN** entry A with Mono Black −32 000 UAH and Електроніка +32 000 UAH, entry B with Privat −5 000 UAH and Електроніка +5 000 UAH, and entry C with Mono Black −800 UAH and Продукти +800 UAH
- **WHEN** a member reads `GET /api/entries?account=<Mono Black>&category=<Електроніка>`
- **THEN** only A is returned

#### Scenario: Values of one dimension combine with OR
- **GIVEN** entries tagged `trip=lviv`, `trip=odesa` and `trip=kyiv`
- **WHEN** a member reads `GET /api/entries?tag=trip=lviv&tag=trip=odesa`
- **THEN** the first two are returned

#### Scenario: Amount in a selected asset
- **GIVEN** an exchange with Bank UAH −41 000 UAH, Conversion +41 000 UAH, Conversion −1 000 USD and Bank USD +1 000 USD
- **WHEN** a member filters by `asset=<USD>&amountMin=10000`
- **THEN** the exchange is not returned, while `amountMin=10000` alone returns it

#### Scenario: Search ignores case
- **WHEN** a member filters by `q=сільпо` and an entry's description is «Сільпо, Велика Васильківська»
- **THEN** the entry is returned

### Requirement: Ledger filter periods
A `period` or a `from` / `to` range SHALL be resolved in the current wallet's zone at the time of
the request: a date range covers from the start of `from` to the end of `to` in that zone, and a
missing end is open. A `zone` parameter is not part of the filter.
The presets cover: `today` the current day; `this-week` Monday of the current week to today;
`this-month` and `this-year` the first day of the current month or year to today;
`last-month` and `last-year` the whole previous month or year; `last-30-days` today and the 29
days before it; `last-12-months` the 11 whole months before the current one and the current one to today.

#### Scenario: This month in Kyiv
- **GIVEN** the wallet's zone is `Europe/Kyiv` and it is 2026-12-05 10:00 in Kyiv
- **WHEN** a member reads `GET /api/entries?period=this-month`
- **THEN** entries from 2026-12-01 00:00 Kyiv time up to now are returned, and an entry at 2026-11-30 23:30 Kyiv time is not

#### Scenario: Open-ended range
- **GIVEN** the wallet's zone is `Europe/Kyiv`
- **WHEN** a member filters by `from=2026-01-01`
- **THEN** every entry from the start of 1 January 2026 in Kyiv onwards is returned

#### Scenario: Last 12 months
- **GIVEN** it is 13 December 2026 in the wallet's zone
- **WHEN** a member reads `GET /api/entries?period=last-12-months`
- **THEN** entries from 1 January 2026 to 13 December 2026 are returned, and on 5 January 2027 those from 1 February 2026

### Requirement: Ledger filter folders
A `folder` SHALL stand for every item in that folder and its sub-folders at the time of the
query, in the dimension of the folder's kind: `Accounts` → accounts, `Income` and `Expense` →
categories, `Assets` → assets, `Subjects` → subjects. Folders and ids of one dimension combine
with OR. An item added to the folder later is matched by the same filter later. A folder that is
not in the current wallet has no dimension to fall into, so the whole filter SHALL match nothing
rather than widen.

#### Scenario: Deleted folder never widens the filter
- **GIVEN** a link filtered by the folders «MonoBank» and «Старі картки», after which «Старі картки» was deleted
- **WHEN** a member opens the link again
- **THEN** no entries are listed

#### Scenario: Folder of cards
- **GIVEN** the accounts folder «MonoBank» holds Mono Black and a sub-folder with Mono USD
- **WHEN** a member reads `GET /api/entries?folder=<MonoBank>&category=<Електроніка>`
- **THEN** electronics bought from Mono Black or Mono USD are returned

#### Scenario: Account added to the folder later
- **GIVEN** a saved link filtered by the folder «MonoBank»
- **WHEN** a member moves Mono White into «MonoBank» and opens the link again
- **THEN** entries on Mono White are matched too

### Requirement: Ledger filter in the web address
The web app SHALL keep a screen's ledger filter in its address with the same parameter names and
value formats as the API. A filtered
screen SHALL survive reload and be shareable as a link. Invalid parameters in the address SHALL
be dropped from it rather than widen or break the screen. Each active value SHALL be shown as a
chip under the toolbar (`ws-active-filters`), named by its dimension:

| Dimension | Chip |
| --- | --- |
| search | «Пошук: кава» |
| period | «Період: Цей місяць», «Період: 01.11.2026 – 30.11.2026», «Період: з 01.01.2026» |
| kind | «Тип: Витрата», named as everywhere in the app («Початковий баланс» for `Opening`) |
| accounts, categories, assets, subjects | «Рахунок: Mono Black», «Категорія: Електроніка», «Актив: USD», «Об'єкт: Квартира»; a folder as «Рахунки: MonoBank» (the dimension in the plural); an id not found in the wallet as «Рахунок: невідомий», a folder not found as «Папка: невідома» |
| tags | «Тег: trip=lviv» |
| amount | «Сума: від 1 000 до 5 000», «Сума: від 1 000», «Сума: до 5 000» |

Removing a chip removes that one value from the address.

#### Scenario: Filtered link survives reload
- **WHEN** a member opens `/entries?period=last-month&category=<Електроніка>&tag=trip=lviv` and reloads
- **THEN** the same entries are listed and the chips «Період: Минулий місяць», «Категорія: Електроніка» and «Тег: trip=lviv» are shown

#### Scenario: Invalid value in the address
- **WHEN** a member opens `/entries?period=next-decade&kind=Spending`
- **THEN** `period` is dropped from the address and the spendings are listed

### Requirement: Filter panel
The web app SHALL offer one filter panel for the ledger filter (`ws-ledger-filter`), which a
screen places as a column or in a sheet and configures with the dimensions it offers. Its
sections, in this order:

- «Пошук»: a text field, applied 300 ms after typing stops;
- «Період»: «Сьогодні», «Цей тиждень», «Цей місяць», «Минулий місяць», «30 днів», «12 місяців», «Цей рік»,
  «Минулий рік» and «Свій період» with two date fields;
- «Тип»: a checkbox per kind;
- «Рахунки», «Категорії» (expenses, then income), «Активи», «Об'єкти»: the wallet's tree with a
  checkbox per item and per folder, retired items marked and listed last, and a search field when
  the tree has more than 8 items; a checked folder shows its items as checked and not separately
  selectable;
- «Теги»: the tags already chosen, and «Додати тег» with a key, then its values with «Будь-яке»
  first, fed by `GET /api/tags`;
- «Сума»: «від» and «до» fields.

A section with an active value shows the number of values and starts open; the others start
closed except «Пошук» and «Період». The panel header has «Скинути», shown while any value is
active. Every change applies at once to the screen and its address.

#### Scenario: Picking a folder
- **WHEN** a member checks the folder «MonoBank» in «Рахунки»
- **THEN** its accounts show as checked, the address gets `folder=<MonoBank>`, and the chip «Рахунки: MonoBank» shows

#### Scenario: Custom period
- **WHEN** a member picks «Свій період» and enters 01.11.2026 and 30.11.2026
- **THEN** the address gets `from=2026-11-01&to=2026-11-30` and the chip reads «Період: 01.11.2026 – 30.11.2026»

### Requirement: Custom period fields show whole dates
The two date fields of «Свій період» SHALL show the whole date, its placeholder and the calendar
button without overlap wherever the filter panel is placed (the filter column or a sheet).

#### Scenario: A custom period in the filter column
- **WHEN** a member picks «Свій період» on «Операції» at 1800 px (the filter column is shown) and enters 15.12.2026 in «Від»
- **THEN** «Від» reads 15.12.2026 in full, and the empty «До» below it shows its whole placeholder beside the calendar button

#### Scenario: A custom period in the filter sheet
- **WHEN** a member opens «Фільтри» on «Операції» at 1280 px, picks «Свій період» and enters 01.12.2026 and 15.12.2026
- **THEN** both dates read in full
