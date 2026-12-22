# imports-mappers Specification

## Purpose

Mapping in the `imports` module: wallet-scoped lookups that resolve values from a bank or exchange (card, IBAN, MCC, currency code, keywords) to accounts or assets; mappers that extract typed fields from JSON or CSV payloads and map each row into a balanced, single-asset entry draft (counterpart from a lookup, else `Unsorted`; fees as extra postings in the same entry); a write-free check of the drafts against the ledger rules; and a preview against a pasted sample, with the lookup and mapper editors in the web app. Ingest, dedup and committing are left to the ingest capabilities.

## Requirements

### Requirement: Manage lookups
A wallet SHALL keep **lookups** ([domain-model.md](../../../../project/architecture/domain-model.md#imports-imports)):
`id`, `name` (1–64 characters, trimmed, unique in the wallet case-insensitively), `target`
(`Account` | `Asset`, fixed at creation), `entries` (ordered, at most 500) and an optional
`default`. Each entry is a **matcher** and a target id:

- `Exact { text }` — 1–128 characters; matches a value equal to it after trimming both,
  case-insensitively;
- `Keyword { text }` — 1–128 characters; matches a value containing it, case-insensitively;
- `Range { from, to }` — decimals with `from ≤ to`, both inclusive; matches a value that parses
  as a number in it (one value is `from = to`).

An `Account` lookup's entries and default SHALL name active non-system accounts of the wallet
(any type: balance-sheet accounts and categories); an `Asset` lookup's SHALL name active assets
enabled in the wallet. A wallet SHALL have at most 100 lookups.

Endpoints (wallet routes, tag `Imports`):

| Method & path | Body | Success |
| --- | --- | --- |
| `GET /api/imports/lookups` | — | `200` lookups sorted by name |
| `POST /api/imports/lookups` | `LookupData` | `201` the lookup |
| `GET /api/imports/lookups/{lookupId}` | — | `200` the lookup |
| `PUT /api/imports/lookups/{lookupId}` | `LookupData` without `target` | `200` the lookup |
| `DELETE /api/imports/lookups/{lookupId}` | — | `204` |

Declared errors:
- body rules (name, sizes, matcher texts, `from ≤ to`, duplicate matchers) → `ValidationFailed` (Invalid) with the field path;
- `LookupNotFound(lookup)` (NotFound) — read, update or delete of an id not in the wallet;
- `LookupNameTaken(name)` (Conflict);
- `LookupLimitReached(limit)` (Conflict) — the 101st lookup;
- `LookupAccountNotFound(account)` (NotFound) — an account not in the wallet, a system account or a retired one;
- `LookupAssetNotEnabled(asset)` (Conflict) — an asset that is not an active wallet asset;
- `LookupInUse(lookup, mappers)` (Conflict) — delete of a lookup a mapper refers to.

Authorization: any member of the current wallet.

#### Scenario: Member creates an MCC lookup
- **GIVEN** wallet W has the expense categories Groceries and Restaurants
- **WHEN** a member posts a lookup «MCC» with target `Account`, entries `Range 5411–5411 → Groceries`, `Range 5811–5814 → Restaurants`
- **THEN** the response is `201` with the lookup, its id and the entries in the order posted

#### Scenario: Name taken
- **GIVEN** W has a lookup «Mono cards»
- **WHEN** a member creates a lookup «mono CARDS»
- **THEN** the response is `409` `LookupNameTaken`

#### Scenario: Entry names a category of another wallet
- **WHEN** a member of W creates an `Account` lookup whose entry names an account of wallet X
- **THEN** the response is `404` `LookupAccountNotFound` with that account

#### Scenario: Asset lookup with a disabled asset
- **GIVEN** EUR is disabled in W
- **WHEN** a member creates an `Asset` lookup with `Exact "978" → EUR`
- **THEN** the response is `409` `LookupAssetNotEnabled`

#### Scenario: Invalid range
- **WHEN** a member creates a lookup with `Range 5814–5811`
- **THEN** the response is `400` `ValidationFailed` naming `entries[0].match`

#### Scenario: Lookup used by a mapper cannot be deleted
- **GIVEN** mapper «Monobank» uses the lookup «MCC»
- **WHEN** a member deletes «MCC»
- **THEN** the response is `409` `LookupInUse` listing «Monobank»'s id, and the lookup stays

#### Scenario: Lookup of another wallet is not found
- **WHEN** a member of W reads a lookup id of wallet X
- **THEN** the response is `404` `LookupNotFound`

### Requirement: Lookup resolution
A lookup SHALL resolve a value by trying its entries in order and returning the target of the
first matching entry; when none matches, its default; when there is no default, nothing. Text
values are trimmed first; an empty or absent value matches no entry. A `Range` matches only a
value that parses as a decimal (digits with an optional sign and `.`). Resolving over an
ordered list of values SHALL try every entry against the first value, then against the next,
and fall back to the default only after the last value.

#### Scenario: First matching entry wins
- **GIVEN** a lookup with `Keyword "сільпо" → Groceries` then `Keyword "сіль" → Other`
- **WHEN** it resolves «Сільпо Київ»
- **THEN** the result is Groceries

#### Scenario: MCC first, then description, then default
- **GIVEN** a category lookup with `Range 5411–5411 → Groceries`, `Keyword "uber" → Taxi` and default Uncategorized
- **WHEN** it resolves the values `[4121, "Uber Trip"]`
- **THEN** the result is Taxi
- **AND** resolving `[4121, "Bolt"]` gives Uncategorized

#### Scenario: Number value in a range
- **GIVEN** a lookup with `Range 5811–5814 → Restaurants`
- **WHEN** it resolves «5812»
- **THEN** the result is Restaurants

### Requirement: Manage mappers
A wallet SHALL keep **mappers**: `id`, `name` (1–64, unique in the wallet case-insensitively),
`format` (`Json` | `Csv`), `extract` and `bindings`. A wallet SHALL have at most 50 mappers.

**Extract.**
- `Json`: `itemsPath` — a path to the items: an array (each element is a row) or an object (one
  row). Paths are dot-separated keys with optional `[n]` indexes (`data.statementItem`,
  `result.list`); the empty path is the root.
- `Csv`: `delimiter` (`,`, `;` or tab), `header` (the first row after skipped ones names the
  columns), `skipRows` (0–20 leading rows ignored). Quoted values follow RFC 4180; empty lines
  are ignored.
- `fields` — 1 to 30, each `{ name, source, type, transform }`: `name` matches
  `^[a-z][a-zA-Z0-9_]{0,31}$` and is unique; `source` is, for `Json`, a path relative to the
  item, or from the payload root when it starts with `$.`, and for `Csv` a column name (with a
  header) or a 1-based column number; `type` is `Text`, `Number` or `DateTime`.
  - `Number` transform: `decimalComma` (`,` is the decimal separator), `scale` 0–18 (the value
    is divided by 10^scale: `-81074` with scale 2 is `-810.74`), `negate`. Spaces and
    non-breaking spaces inside the number are ignored.
  - `DateTime` transform: `format` — `EpochSeconds`, `EpochMillis`, `Iso` (an instant with an
    offset, or a local date-time read in the wallet's zone) or a pattern such as
    `dd.MM.yyyy HH:mm:ss` (read in the wallet's zone; a pattern without time is the start of
    that day).
  - `Text` values are trimmed; an empty value is absent.

**Bindings** (each names fields by `name`, and the field must have the type given):
- `account` — `{ lookup, field: Text|Number }` (an `Account` lookup) or `{ fixed: AccountId }`;
- `amount` — a `Number` field; signed: negative is money out of the account;
- `asset` — optional: `{ lookup, field }` (an `Asset` lookup) or `{ fixed: AssetId }`;
- `datetime` — a `DateTime` field;
- `description` — optional `Text` field;
- `counterpart` — optional `{ lookup, fields: [1..5] }` (an `Account` lookup);
- `fees` — up to 3 `{ field: Number, category: AccountId }`, the category an `Expense` account;
- `tags` — up to 10 `{ key, field }`, keys unique, 1–50 characters.

Endpoints (tag `Imports`): `GET /api/imports/mappers` (sorted by name), `POST
/api/imports/mappers` (`201`), `GET`, `PUT` and `DELETE /api/imports/mappers/{mapperId}` (`200`,
`200`, `204`), with `MapperData` = `{ name, format, extract, bindings }`; the format can change
on update.

Declared errors:
- body rules (sizes, names, paths, unknown or mistyped field references, missing bindings, an extract that does not fit the format) → `ValidationFailed` with the field path;
- `MapperNotFound(mapper)` (NotFound), `MapperNameTaken(name)` (Conflict), `MapperLimitReached(limit)` (Conflict);
- `MapperLookupNotFound(lookup)` (NotFound), `MapperLookupWrongTarget(lookup, expected)` (Invalid);
- `MapperAccountNotFound(account)` (NotFound) — a fixed account or a fee category not in the wallet, system or retired;
- `MapperAccountWrongType(account, expected)` (Invalid) — a fixed account that is not `Asset`/`Liability` (`expected` is `Asset`), a fee category that is not `Expense` (`expected` is `Expense`);
- `MapperAssetNotEnabled(asset)` (Conflict);
- `MapperInUse(mapper, sources)` (Conflict) — delete of a mapper an import source uses (`imports-ingest`); the sources are listed;
- `MapperFieldInUse(field, sources)` (Conflict) — an update that removes a field, or changes its type, while a source using the mapper builds its dedup key from it (`imports-ingest`).

Authorization: any member of the current wallet.

#### Scenario: Member saves a Monobank webhook mapper
- **GIVEN** W has the lookups «Mono cards» (`Account`), «Currencies» (`Asset`) and «MCC» (`Account`)
- **WHEN** a member posts a `Json` mapper with `itemsPath` `data.statementItem`, fields `card` (`$.data.account`), `id`, `time` (`EpochSeconds`), `amount` (scale 2), `currency`, `mcc`, `description`, `fee` (`commissionRate`, scale 2), bound to those lookups with the counterpart over `[mcc, description]` and the fee to Bank fees
- **THEN** the response is `201` with the mapper

#### Scenario: Binding names an unknown field
- **WHEN** a member saves a mapper whose `amount` binding names `sum`, which is not a field
- **THEN** the response is `400` `ValidationFailed` naming `bindings.amount`

#### Scenario: Lookup of the wrong target
- **WHEN** a member binds `account` to the `Asset` lookup «Currencies»
- **THEN** the response is `400` `MapperLookupWrongTarget` with expected `Account`

#### Scenario: Fee category must be an expense
- **WHEN** a member binds a fee to the income category Salary
- **THEN** the response is `400` `MapperAccountWrongType` with expected `Expense`

#### Scenario: Mapper used by a source cannot be deleted
- **GIVEN** the source «Mono Black» uses the mapper «Monobank»
- **WHEN** a member deletes «Monobank»
- **THEN** the response is `409` `MapperInUse` listing «Mono Black»'s id, and the mapper stays

### Requirement: Extract rows
Extraction SHALL turn a payload into ordered rows of typed field values, applying each field's
transform. A field whose source is missing or empty is absent in that row; a value that cannot
be read as its type is a **field problem** of that row (field name and reason), not a failure
of the payload. A payload that is not valid JSON, an items path that does not exist or points
to neither an array nor an object, or CSV with a missing header column named by a field SHALL
fail the whole payload with `MapperSampleUnreadable(reason)` (Invalid).

#### Scenario: Monobank webhook item
- **GIVEN** the Monobank mapper and a webhook body `{ type: "StatementItem", data: { account: "abc", statementItem: { id: "Zx1", time: 1733822400, amount: -81074, currencyCode: 980, mcc: 5411, description: "Сільпо", commissionRate: 0 } } }`
- **WHEN** it is extracted
- **THEN** there is one row with `card = "abc"`, `id = "Zx1"`, `time = 2024-12-10T09:20:00Z`, `amount = -810.74`, `currency = "980"`, `mcc = 5411`, `description = "Сільпо"`, `fee = 0`

#### Scenario: CSV with a header and a comma decimal
- **GIVEN** a `Csv` mapper with delimiter `;`, header, field `amount` from column «Сума» with `decimalComma`, field `date` from «Дата» with pattern `dd.MM.yyyy HH:mm`
- **WHEN** it extracts `Дата;Сума\n10.12.2026 14:05;"-1 250,50"`
- **THEN** there is one row with `amount = -1250.50` and `date` 14:05 on 10.12.2026 in the wallet's zone

#### Scenario: Unreadable value is a row problem
- **WHEN** a row's `amount` is «abc»
- **THEN** that row has the field problem `amount` (not a number) and the other rows are extracted

#### Scenario: Not JSON
- **WHEN** a `Json` mapper extracts `<html>`
- **THEN** extraction fails with `MapperSampleUnreadable`

### Requirement: Map a row into an entry draft
Each extracted row SHALL be mapped into one **entry draft** or **skipped** with a reason, purely
from the row, the mapper, its lookups and the wallet's accounts:

1. Field problems of a bound field skip the row (`FieldProblem`). Absent `account`, `amount` or
   `datetime` values skip it (`MissingValue` with the binding).
2. The account resolves through its binding; nothing resolved, or not an active `Asset`/
   `Liability` account, skips the row (`AccountUnresolved` with the value).
3. A zero amount skips the row (`ZeroAmount`).
4. The asset resolves through its binding; without one, or when it resolves nothing, it is the
   account's first supported asset; an account supporting any asset with no asset resolved skips
   the row (`AssetUnresolved`).
5. The counterpart resolves over its fields; nothing resolved, no counterpart binding, or a
   resolved account equal to the row's account gives the wallet's `Unsorted` account.
6. The draft has the row's date and time, description, tags (a tag whose field is absent is left
   out) and postings in this order: the account with the signed amount; the counterpart with its
   negation; for each fee whose value is present and non-zero, the account with `−|fee|` and the
   fee category with `+|fee|`. All postings are in the one asset.
7. The draft's kind is `Transfer` when the counterpart is an `Asset`, `Liability` or `Equity`
   account other than `Unsorted`; otherwise `Spending` for a negative amount and `Income` for a
   positive one.

Every draft is then checked against the ledger rules without writing (posting accounts active,
the asset enabled and supported by each account); the problems found are reported with the
draft (`AccountRetired`, `AssetNotEnabled`, `AssetNotSupported`), the draft is still shown.

#### Scenario: Grocery spending by MCC
- **GIVEN** the Monobank mapper, «Mono cards» `Exact "abc" → Mono Black`, «MCC» `Range 5411–5411 → Groceries`
- **WHEN** the row of the Monobank scenario is mapped
- **THEN** the draft is a `Spending` at 2024-12-10T09:20:00Z, «Сільпо», with Mono Black −810.74 UAH and Groceries +810.74 UAH

#### Scenario: Unknown counterpart posts to Unsorted
- **GIVEN** the row has MCC 4829 and description «Переказ на картку», which «MCC» does not resolve and it has no default
- **WHEN** it is mapped
- **THEN** the draft has Mono Black −500 UAH and Unsorted +500 UAH, kind `Spending`

#### Scenario: Fee in the same entry
- **GIVEN** a row with amount −1000 and fee 5
- **WHEN** it is mapped
- **THEN** the draft has Mono Black −1000, the counterpart +1000, Mono Black −5 and Bank fees +5, all UAH

#### Scenario: Unknown card is skipped
- **GIVEN** «Mono cards» has no entry for «xyz» and no default
- **WHEN** a row with `card = "xyz"` is mapped
- **THEN** the row is skipped with `AccountUnresolved` and the value «xyz»

#### Scenario: Asset from the account
- **GIVEN** a mapper without an asset binding and Mono Black supports UAH first
- **WHEN** a row is mapped
- **THEN** the draft's postings are in UAH

#### Scenario: Ledger problem is reported
- **GIVEN** «Currencies» resolves «840» to USD and Mono Black supports only UAH
- **WHEN** a USD row on Mono Black is mapped
- **THEN** the draft is shown with the problem `AssetNotSupported` (Mono Black, USD)

### Requirement: Preview a mapper
`POST /api/imports/mappers/preview` (tag `Imports`) SHALL take `{ mapper: MapperData, sample }`
— the mapper as being edited, saved or not, and the sample payload as text of at most 1 MiB —
validate the mapper as saving does, extract and map the sample, and return `200` with `total`
(rows extracted) and the first 200 rows, each with its index, its field values (absent ones
null), its field problems and either the draft with its ledger problems or the skip reason.
Nothing SHALL be stored and no entry written.

Declared errors: `ValidationFailed`, `MapperLookupNotFound`, `MapperLookupWrongTarget`,
`MapperAccountNotFound`, `MapperAccountWrongType`, `MapperAssetNotEnabled`,
`MapperSampleUnreadable`; a sample over 1 MiB is `ValidationFailed` naming `sample`.

Authorization: any member of the current wallet; lookups and accounts are those of the current
wallet.

#### Scenario: Preview leaves the ledger untouched
- **GIVEN** W has no entries
- **WHEN** a member previews the Monobank mapper against a statement of 3 items
- **THEN** the response has `total` 3 with three rows and W still has no entries

#### Scenario: Preview of an unsaved mapper
- **WHEN** a member previews a mapper that has never been saved
- **THEN** the rows are mapped with it as posted

#### Scenario: Large statement is cut
- **WHEN** a member previews a CSV of 500 rows
- **THEN** `total` is 500 and 200 rows are returned

### Requirement: Imports isolation in the database
The `imports` tables SHALL be wallet-scoped with RLS forced (`wallet_isolation`), so a wallet
transaction reads and writes only its own lookups and mappers. References to accounts and
assets are logical ids validated through `wallets.api`, never foreign keys.

#### Scenario: Other wallets' lookups are invisible
- **GIVEN** wallet X has a lookup
- **WHEN** a query in W's transaction reads every lookup without a filter
- **THEN** X's lookup is not returned

### Requirement: Imports screen
The destination «Імпорт» SHALL show three tabs, each its own address: «Джерела» (`/imports`, see `imports-ingest`), «Мапери» (`/imports/mappers`) — the wallet's
mappers by name with their format, and «Довідники» (`/imports/lookups`) — the lookups by name with their target
(«Рахунки» / «Активи») and number of entries, each tab with «Новий мапер» / «Новий довідник» and
an empty state offering it. A row opens its editor. Layout per `design/imports-mappers/`.

#### Scenario: Empty wallet
- **WHEN** a member opens «Імпорт» in a wallet without mappers
- **THEN** «Мапери» shows «Маперів ще немає» with «Новий мапер»

#### Scenario: Field of a dedup key cannot be removed
- **GIVEN** the source «Mono Black» uses «Monobank» with the dedup key `Field id`
- **WHEN** a member saves «Monobank» without the field `id`
- **THEN** the response is `409` `MapperFieldInUse` naming `id` and «Mono Black»

### Requirement: Lookup editor
The lookup page (`/imports/lookups/new`, `/imports/lookups/:lookupId`) SHALL edit the name, the
target (only when new), the entries as a table — matcher type («Точно», «Містить»,
«Діапазон»), its text or from–to, and the target picked from active non-system accounts
(grouped by tree) or enabled assets — with adding, removing and moving entries up and down, and
the default. Saving shows a toast and returns to the list; deleting asks for confirmation.
Server errors are shown by code on the field they name; `LookupInUse` names the mappers.

#### Scenario: Member adds an MCC range
- **WHEN** a member opens «MCC», adds «Діапазон» 5811–5814 → Restaurants and saves
- **THEN** a toast confirms it and the list shows «MCC» with one more entry

#### Scenario: Deleting a lookup in use
- **WHEN** a member deletes «MCC», used by «Monobank», and confirms
- **THEN** the page shows that «Monobank» uses it, and «MCC» stays

### Requirement: Mapper editor
The mapper page (`/imports/mappers/new`, `/imports/mappers/:mapperId`) SHALL edit the mapper in
sections — «Формат і рядки» (format, items path or CSV options), «Поля» (one row per field:
name, source, type and its transform), «Операція» (pickers for the account, asset and
counterpart lookups and the fixed accounts, field pickers offering fields of the required type,
fees, tags) — next to a **preview pane**: a text area for the sample and, once it has text, the
result refreshed shortly after each change, with the total, then per row the drafts as postings
(account, signed amount, asset), skipped rows with their reason, and problems highlighted. Where
the page has less than 980 px for both, on the phone layout included, the preview is a tab after
the form. A field whose row does not fit the form is a block with captions: name and source, then
type and transform. Server errors in the form are shown on the field they name; preview errors
(`MapperSampleUnreadable`) are shown in the pane, and the preview never blocks saving.

#### Scenario: Live preview
- **GIVEN** a member edits «Monobank» with a pasted webhook body
- **WHEN** they change the counterpart lookup to «MCC»
- **THEN** shortly after, the pane shows the row's draft Mono Black −810,74 ₴ / Groceries +810,74 ₴

#### Scenario: Skipped row in the preview
- **WHEN** the pasted body names an unknown card
- **THEN** the pane shows the row as skipped: «Рахунок не знайдено: xyz»

#### Scenario: Unreadable sample
- **WHEN** a member pastes text that is not JSON into a `Json` mapper's preview
- **THEN** the pane says the sample cannot be read, and «Зберегти» stays available

#### Scenario: A mapper in a narrow window
- **WHEN** a member opens «Новий мапер» with the window 900 px or 390 px wide
- **THEN** the form and the check are two tabs, the name of every field and the chosen option of every select are whole, and the page has no horizontal scroll

### Requirement: Lookup records table is readable
The records table of the lookup page SHALL be readable at the form page width: the matcher select
shows the whole name of every matcher type, the target takes the room left over, and the headers
stay on one line. «вище» shows an upward arrow and «нижче» a downward one; a move that is not
possible (the first record up, the last down) is disabled.

#### Scenario: The records table reads at a glance
- **GIVEN** a lookup with the records «Містить» «сільпо» → «Продукти, супермаркети» and «Діапазон» 5811–5814 → «Ресторани»
- **WHEN** a member opens it at 1440 px
- **THEN** «Містить», «Діапазон» and both targets are shown whole, the headers are on one line, and the first record's «вище» shows an upward arrow and is disabled
