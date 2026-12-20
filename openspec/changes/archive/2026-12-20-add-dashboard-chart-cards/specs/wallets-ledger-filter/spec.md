## MODIFIED Requirements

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
