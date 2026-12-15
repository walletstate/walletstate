# wallets-subjects Specification

## Purpose

Subjects (objects of accounting) of a wallet in the `wallets` module: what money goes to or comes from, kept in their own folder tree with server-kept order, optionally linked to a wallet asset or a holding account, set on postings one per posting, and reported per period, account and asset; Row-Level Security on `subjects`; and the «Об'єкти» screen and the subject page of the web app.

## Requirements

### Requirement: Subject fields and validation
A `Subject` ([domain-model.md](../../../../project/architecture/domain-model.md#subject-object-of-accounting))
SHALL have `id`, `folder` (a `FolderId` or null), `name`, `link` (null, `{ type: "Asset", asset }`
or `{ type: "Account", account }`), `icon` (an `IconId` or null), `kind` (`General` | `Deposit` | `Bond` | `Fund` | `Stock`, read-only: `Deposit` while
the subject has deposit terms, see `wallets-deposit-terms`; `Bond`, `Fund` or `Stock` while it has holding settings and its link is an asset of that type, see `wallets-holdings`), `tags` (ordered `{ key, value }` list), `idx` and
`isActive`. The API SHALL NOT expose the wallet a subject belongs to.

| Field | Rule |
| --- | --- |
| `name` | 1–64 characters after trimming; unique among the wallet's subjects, compared case-insensitively (retired subjects included) |
| `folder` | null (top level) or a `Subjects` folder of the current wallet (`SubjectFolderNotFound`, NotFound, 404) |
| `idx` | kept by the server: the subjects of one folder (or of the top level) are numbered `0..n-1` without gaps after every change |
| `link.asset` | an active wallet asset of the current wallet whose catalogue asset is active |
| `link.account` | an active `Asset`, `Liability` or `Equity` account of the current wallet without a system role |
| `icon` | null or 64 lowercase hex characters; an icon visible to the current wallet (`IconNotFound`, NotFound, 404; see `icons-library`) |
| `tags` | at most 20; key and value 1–50 characters after trimming; keys unique |
| count | at most 1000 subjects per wallet |

Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (Invalid, 400). A taken name SHALL fail with `SubjectNameTaken` (Conflict,
409). A link that is not an active wallet asset or an active `Asset`, `Liability` or `Equity` account without a system role of the wallet
SHALL fail with `SubjectLinkNotFound` (NotFound, 404). An update that keeps the subject's
current link SHALL succeed even if that asset was disabled or that account retired since.
Exceeding the count SHALL fail with `SubjectLimitReached` (Conflict, 409).

#### Scenario: Invalid fields are reported together
- **WHEN** a member creates a subject with a blank name, the same tag key twice and a tag with a 51-character value
- **THEN** the response is `400` with `ValidationFailed` naming `name`, `tags[1].key` and `tags[0].value`, and nothing is created

#### Scenario: Folder of another kind is refused
- **WHEN** a member creates a subject in the accounts folder «Банки»
- **THEN** the response is `404` with `SubjectFolderNotFound`, and nothing is created

#### Scenario: Name is unique case-insensitively
- **GIVEN** a subject «Квартира на Подолі»
- **WHEN** a member creates a subject «квартира на подолі»
- **THEN** the response is `409` with `SubjectNameTaken`

#### Scenario: Link to an account of another wallet
- **WHEN** a member of W creates a subject linked to an account of wallet X
- **THEN** the response is `404` with `SubjectLinkNotFound`, and nothing is created

#### Scenario: Kept link survives a disabled asset
- **GIVEN** a subject «ОВДП 238992» linked to the wallet asset U992, after which U992 was disabled
- **WHEN** a member renames the subject, keeping the link
- **THEN** the update succeeds; linking another subject to U992 is refused with `SubjectLinkNotFound`

#### Scenario: New subjects are general
- **WHEN** a member creates a subject
- **THEN** its `kind` is `General`

#### Scenario: Unknown icon is rejected
- **WHEN** a member creates a subject with a well-formed icon id that no visible icon has
- **THEN** the response is `404` with `IconNotFound`, and nothing is created

### Requirement: List subjects
`GET /api/subjects` (wallet route) SHALL return all subjects of the current wallet, active and
retired, as a flat list ordered by folder, then `idx`. The client builds the tree from
`folder` together with `listFolders` for `kind=Subjects`.

#### Scenario: Subjects of the wallet only
- **GIVEN** wallet W has «Квартира» (0) and «Авто» (1) at the top level, wallet X has «Дача»
- **WHEN** a member of W lists subjects
- **THEN** the response is «Квартира», «Авто»

### Requirement: Create a subject
`POST /api/subjects` (wallet route) SHALL create an active subject from `{ folder?, name,
link?, icon?, tags }` as the last of its folder and return it (`201`).
Authorization: any member of the current wallet.

#### Scenario: Member creates a linked subject
- **WHEN** a member creates «Депозит Mono березень» in the folder «Депозити» linked to the account «Deposit Mar»
- **THEN** the response is `201` with that folder, name and link, the last `idx` of «Депозити», and `isActive` true

### Requirement: Update a subject
`PUT /api/subjects/{subjectId}` (wallet route) SHALL replace `name`, `link`, `icon` and `tags` and
return the subject (`200`); the folder changes only by moving. An unknown subject or one of
another wallet SHALL be `SubjectNotFound` (NotFound, 404). While a subject has deposit terms its
link SHALL stay the same deposit account, and while it has holding settings its link SHALL stay the same
wallet asset; an update that changes it SHALL fail with `SubjectLinkLocked` (Conflict, 409).

#### Scenario: Member removes the link
- **WHEN** a member updates a linked subject with `link: null`
- **THEN** the response is `200` and the subject has no link

#### Scenario: Subject of another wallet
- **WHEN** a member of W updates a subject of wallet X
- **THEN** the response is `404` with `SubjectNotFound`

#### Scenario: Deposit keeps its account
- **GIVEN** «Депозит Mono березень» has deposit terms and is linked to «Mono депозит березень»
- **WHEN** a member updates it with another link or `link: null`
- **THEN** the response is `409` with `SubjectLinkLocked` and nothing changes, while renaming it keeping the link succeeds

#### Scenario: Bond keeps its asset
- **GIVEN** «ОВДП 238968» has holding settings and is linked to the wallet asset `UA4000238968`
- **WHEN** a member updates it with `link: null`
- **THEN** the response is `409` with `SubjectLinkLocked` and nothing changes

### Requirement: Move and reorder a subject
`POST /api/subjects/{subjectId}/move` (wallet route) SHALL move a subject of the current
wallet to `{ folder?, index }` — a `Subjects` folder or the top level, at position `index`
among that folder's subjects (an index past the end places it last) — renumber the old and
new folder and return the subject (`200`). A negative `index` is `ValidationFailed`; a folder
that is not a `Subjects` folder of the wallet is `SubjectFolderNotFound`.

#### Scenario: Move into another folder
- **GIVEN** «Депозити» holds «Mono березень» (0) and «Mono квітень» (1)
- **WHEN** a member moves «Mono березень» to «Архів» at index 99
- **THEN** it is the last subject of «Архів» and «Mono квітень» has `idx` 0

### Requirement: Retire and reactivate a subject
`POST /api/subjects/{subjectId}/retire` and `POST /api/subjects/{subjectId}/reactivate`
(wallet routes) SHALL set `isActive` to false or true and return the subject (`200`). A retired
subject keeps its postings and report; there is no delete. Retiring a retired subject or
reactivating an active one is a no-op that returns the subject.

#### Scenario: Member retires and reactivates
- **WHEN** a member retires «Авто», then reactivates it
- **THEN** each response is `200`, with `isActive` false and then true

### Requirement: Subject report
`GET /api/subjects/{subjectId}/report` (wallet route) with `period` (`Month` | `Year`) and optional `from` and `to` (local dates, both inclusive) SHALL return the
sums of the current postings that carry the subject, grouped by period, account and asset, as
`{ rows: [{ period, account, asset, amount }] }`. `period` is the local date the month or year
starts on in the current wallet's zone; a posting falls into the period of its entry's `datetime`
in that zone, and
into the range when that local date is within `from`–`to`. Rows whose sum is zero are left
out; rows are ordered by period, then account, then asset. `from` after `to` SHALL fail with `ValidationFailed`. An unknown or foreign subject is `SubjectNotFound`.

#### Scenario: Interest per month
- **GIVEN** the subject «Депозит Mono березень» on Income:Interest postings of −150 UAH on 31 January and −157.41 UAH on 28 February, and on a fee of +10 UAH to Expenses:Fees on 28 February
- **WHEN** a member reads the report with `period=Month`, `from=2026-01-01`, `to=2026-12-31`
- **THEN** the rows are 2026-01-01 Interest UAH −150, 2026-02-01 Fees UAH 10 and 2026-02-01 Interest UAH −157.41

#### Scenario: Local date decides the period
- **GIVEN** the wallet's zone is `Europe/Kyiv` and a posting with the subject at 2026-01-31T22:30Z
- **WHEN** a member reads the report by month
- **THEN** the posting counts in the period 2026-02-01

#### Scenario: Deleted entries do not count
- **GIVEN** an entry with the subject that was deleted
- **WHEN** a member reads the report
- **THEN** its postings are not in any row

### Requirement: Subject isolation in the database
The `subjects` table SHALL have Row-Level Security enabled and forced with the
`wallet_isolation` policy and no hard delete. A subject's folder SHALL be a `Subjects` folder
of the same wallet, enforced by the database, which also refuses deleting a folder that holds
subjects. A posting's subject SHALL reference a subject of the same wallet by a foreign key.

#### Scenario: Other wallets' subjects are invisible
- **WHEN** a transaction for wallet W selects from `subjects` without a filter
- **THEN** it sees only W's rows, and inserting a row for wallet X is refused

#### Scenario: Posting on another wallet's subject is refused
- **WHEN** a transaction for wallet W inserts a posting whose `subject_id` is a subject of wallet X
- **THEN** the database refuses it

### Requirement: Subjects screen
The «Об'єкти» destination (`/subjects`, see the mockup snapshots in `design/subjects/`,
`design/deposits/`, `design/bonds/`, `design/distributions/`, `design/holding-payments/` and `design/shell/`) SHALL show the tree of `Subjects` folders. Inside each
folder, after its subfolders, come its subjects, each with:
- its name;
- its link (the asset ticker or account name);
- for a deposit, its current rate and next maturity;
- for a bond, a fund or a stock holding, the units held and its next payment date (marked
  «прогноз» when it is a forecast);
- a link to its subject page (`/subjects/{subjectId}`, whose back link returns to «Об'єкти»).

It has the same tree, folder menus, drag & drop and «Перемістити…» as «Рахунки».
- «Нова папка» and «Новий об'єкт»; a folder's menu gains «Новий об'єкт тут».
- A subject's menu has «Редагувати», «Умови депозиту…» (not for a subject linked to a wallet
  asset), «Налаштування виплат…» (only for a subject linked to a `Bond`, `Fund` or `Stock` wallet
  asset),
  «Перемістити…» and «Архівувати» or «Відновити».
- Retired subjects are hidden unless «Показати архівні» is on, and are then shown dimmed with
  «В архіві».
- The destination has two tabs, part of the URL: «Об'єкти» (`/subjects`, the tree) and
  «Інструменти» (`/subjects/instruments`; the former `/subjects/deposits` redirects there), whose
  label carries the number of deposit accruals and due holding payment parts. The «Інструменти»
  tab shows five blocks:
  - «До запису»: the due deposit accruals and holding payments, oldest first, each with its subject,
    date or period, net and gross minus taxes; a holding payment with one due part has that part's
    actions («Записати», «Прив'язати», «Пропустити»), one with several due parts expands into them
    (see `wallets-holdings`, «Payment parts in the UI»);
  - «Погашення»: deposit maturities and bond redemptions of active subjects in the next 60 days;
  - «Депозити»: every active deposit with its rate, term, balance and next accrual;
  - «Облігації»: every active bond holding with its units, face value, maturity and next payment;
  - «Фонди й акції»: every active fund and stock holding with its units, frequency, last announced
    payment per unit and next payment, a forecast one marked «прогноз».
  Without deposits and holdings it shows an empty state explaining how to add deposit terms or payout
  settings to a subject; a block without items is hidden.
- The subject dialog has «Назва», «Папка», «Пов'язано з» (none, a wallet asset or an account) and
  «Теги»; «Пов'язано з» is read-only for a deposit and a holding.
- Errors: `SubjectNameTaken` under «Назва», `SubjectLinkNotFound` and `SubjectLinkLocked` under
  «Пов'язано з», the others as a toast.
- The empty state «Об'єктів ще немає» offers «Новий об'єкт» and «Нова папка».

#### Scenario: Member creates a subject in a folder
- **WHEN** a member chooses «Новий об'єкт тут» on «Нерухомість», enters «Квартира» and saves
- **THEN** a toast confirms it and «Квартира» shows inside «Нерухомість»

#### Scenario: Subjects have their own destination
- **WHEN** a member opens «Об'єкти» from the navigation and reloads the page
- **THEN** the subjects tree is shown at `/subjects`, and opening «Квартира» then pressing back returns there

#### Scenario: Member records interest from the «Депозити» tab
- **GIVEN** a deposit with a due accrual
- **WHEN** a member opens «Об'єкти» → «Інструменти», chooses «Записати» and confirms
- **THEN** the accrual disappears from «До запису», the tab's count drops, and the deposit account's balance grows by the net amount

#### Scenario: Member records a coupon from the «Інструменти» tab
- **GIVEN** a bond holding with a due coupon
- **WHEN** a member opens «Об'єкти» → «Інструменти», chooses «Записати» on the coupon and confirms
- **THEN** the coupon disappears from «До запису», the tab's count drops, and the payout account's balance grows by the net amount

#### Scenario: Coupon held on two accounts in «До запису»
- **GIVEN** a due coupon with parts for «Mono ОВДП» and «Inzhur»
- **WHEN** a member opens «Об'єкти» → «Інструменти», expands the coupon and records the part of «Inzhur»
- **THEN** the coupon stays in «До запису» with the part of «Mono ОВДП», and the tab's count drops by one

#### Scenario: Deposits tab is part of the URL
- **WHEN** a member opens the «Інструменти» tab and reloads the page, and later opens `/subjects/deposits`
- **THEN** the tab is still selected at `/subjects/instruments`, and the old address lands there too

#### Scenario: Fund distribution in «До запису»
- **GIVEN** a fund holding with a due distribution
- **WHEN** a member opens «Об'єкти» → «Інструменти»
- **THEN** «До запису» lists the distribution with «Записати», and «Фонди й акції» lists the fund with its units and next payment

### Requirement: Subject page
Opening a subject SHALL show the subject page. Its content:
- its name, folder path and link;
- a period choice: «Цей рік» by month, a chosen year by month, or «Увесь час» by year, in the
  wallet's zone;
- per asset, from the report: the income (minus the sum on `Income` accounts), the expenses (the
  sum on `Expense` accounts) and the result (income minus expenses);
- a table of periods by category with the result per period;
- «Рух по рахунках»: the sums on the other accounts per account and asset.

Amounts are shown per asset, never converted.

For a deposit, the page SHALL also show:
- a terms summary: rate, term and maturity, interest and its destination, taxes;
- the accrual schedule: due periods first with «Записати», then upcoming and recorded ones; a
  recorded period links to its entry.

«Записати» opens a confirmation with the computed gross, taxes and net, editable, and a
description; for a period without a rate it asks for the gross. After recording, the schedule,
the report and the balances refresh.

For a holding, the page SHALL also show:
- the security: for a bond its asset, face value, issue and maturity dates; for a fund or a stock
  its asset, frequency and last announced payment per unit; and the units held today across the
  wallet's accounts;
- the holding's settings: the payout account of each holding account, income category and taxes;
- the payment schedule: due payments first, then upcoming ones (forecast rows marked «прогноз»,
  with the record date where announced) and closed ones; a payment held on several accounts expands
  into its parts with their actions (see `wallets-holdings`, «Payment parts in the UI»); a recorded
  part links to its entry and shows the units reinvested; payments the wallet did not hold are
  hidden.

«Записати» on a payment part opens a confirmation with the account, its units, the payout account
and the computed gross, taxes and net, editable, and a description. For a distribution or a dividend it also offers
«Реінвестувати»: the units, the cost (the net by default) and the account that receives them;
what stays of the net remains on the payout account.

#### Scenario: Result of a deposit
- **GIVEN** the subject «Депозит Mono березень» with interest of 150 and 157.41 UAH and a fee of 10 UAH this year
- **WHEN** a member opens its page
- **THEN** UAH shows income 307.41, expenses 10 and result 297.41, with January and February rows

#### Scenario: Deposit page shows the schedule
- **GIVEN** «Депозит Mono березень» has terms and one due period
- **WHEN** a member opens its page
- **THEN** the terms summary shows «14 %», «12 міс., пролонгується» and the maturity date, and the schedule lists the due period first with «Записати»

#### Scenario: Bond page shows the schedule
- **GIVEN** «ОВДП 238968» holds 30 units, and its asset has a due coupon of 82.85 UAH per unit and a redemption later
- **WHEN** a member opens its page
- **THEN** the page shows 30 units, the face value 1 000 UAH and the maturity date, and the schedule lists the due coupon first with gross 2 485.50 UAH and «Записати», «Прив'язати» and «Пропустити», then the upcoming payments

#### Scenario: Member records and reinvests a distribution
- **GIVEN** «Inzhur REIT» has a due distribution with net 94.60 UAH
- **WHEN** a member presses «Записати», turns on «Реінвестувати», enters 9 units for 94.50 UAH into «ICU Broker» and confirms
- **THEN** the distribution is recorded with «реінвестовано 9», and the subject's units grow by 9

### Requirement: Subject icon in the UI
The subject dialog SHALL have «Іконка», which opens the icon picker with the purpose
`Subjects` (see `icons-library`). The «Об'єкти» tree and the subject page header SHALL show a
subject's icon when it has one, and the current marker otherwise; the posting's subject select
shows no marker and stays as it is. `IconNotFound` is shown under «Іконка».

#### Scenario: Member gives a subject an icon
- **WHEN** a member edits «Квартира на Подолі», picks an icon in «Іконка» and saves
- **THEN** the subject shows that icon in «Об'єкти» and on its page

### Requirement: Tag filter on subjects
The «Об'єкти» tab SHALL have the tag filter control (see `wallets-tags`), fed by the keys of
subjects, filtering the loaded tree the same way as on «Рахунки»: matching subjects and the
folders on their path, «Показати архівні» respected, and «Немає об'єктів з цим тегом» with
«Скинути фільтр» when nothing matches. Each subject row and the subject page show the subject's
tags, each applying itself as the filter when clicked.

#### Scenario: Filter by key
- **GIVEN** subjects «Квартира» tagged `city=kyiv` and «Дача» tagged `city=irpin`, and «Авто» without tags
- **WHEN** a member opens «Об'єкти» with `?tag=city`
- **THEN** «Квартира» and «Дача» are shown and «Авто» is not
