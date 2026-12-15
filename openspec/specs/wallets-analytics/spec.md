# wallets-analytics Specification

## Purpose

Read-only questions over the ledger in the `wallets` module: totals by category over a period with a comparison period, selected by the shared ledger filter, and the analytics screen that shows them.

## Requirements

### Requirement: Totals by category
`GET /api/analytics/categories` (wallet route) SHALL take the ledger filter parameters
(`wallets-ledger-filter`) and the comparison parameters, and return
`{ period, compared, rows }`:
- `rows` holds `{ category, asset, amount, comparedAmount }` per category (an account of type
  `Income` or `Expense`) and asset: the sum of the **counted postings** of the period, and of the
  compared period;
- `period` is `{ from, to }`, the local dates the filter's period covers in the wallet's zone,
  both inclusive; an end that is open is null;
- `compared` is `{ from, to }` of the compared period, or null when nothing is compared;
  `comparedAmount` is null exactly when `compared` is.

Amounts SHALL be exact decimals in the ledger's sign: spending is positive on an expense category,
earned income is negative on an income category, and a refund reduces its category. Amounts in
different assets SHALL never be added or converted. A row SHALL be left out when its amount and its
compared amount are both zero; a sum that is zero on one side only is `0`. Rows are ordered by
category, then asset. Retired categories are included. Amounts on `Unsorted` and other system
accounts are not categories and are not returned.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400).

#### Scenario: Spending and income of a month
- **GIVEN** in November 2026 «Продукти» got +800 UAH and +200 UAH, «Подорожі» +50 EUR and «Зарплата» −40 000 UAH
- **WHEN** a member reads `GET /api/analytics/categories?from=2026-11-01&to=2026-11-30`
- **THEN** the rows are Продукти 1 000 UAH, Подорожі 50 EUR and Зарплата −40 000 UAH, `compared` is null and so is every `comparedAmount`

#### Scenario: Fee of a transfer is spending
- **GIVEN** a transfer between two accounts of 1 000 UAH with a fee of 10 UAH on «Комісії»
- **WHEN** a member reads the totals of its period
- **THEN** the only row is Комісії 10 UAH

#### Scenario: Refund reduces its category
- **GIVEN** «Одяг» has +2 000 UAH and a refund of −500 UAH in the period
- **WHEN** a member reads the totals
- **THEN** Одяг is 1 500 UAH

#### Scenario: Deleted and changed entries
- **GIVEN** an entry of 300 UAH on «Кафе» that was changed to 250 UAH, and another that was deleted
- **WHEN** a member reads the totals
- **THEN** Кафе is 250 UAH

#### Scenario: Local date decides the period
- **GIVEN** the wallet's zone is `Europe/Kyiv` and a spending at 2026-11-30T22:30Z
- **WHEN** a member reads the totals of `from=2026-12-01&to=2026-12-31`
- **THEN** the spending is counted, because it is 1 December in Kyiv

#### Scenario: Other wallets
- **WHEN** a member of W reads the totals with `category=<a category of wallet X>`
- **THEN** the response is `200` with no rows, and no amount of X is ever included

### Requirement: Counted postings
The ledger filter SHALL select entries by its own rules. Of the matching entries, a posting SHALL be
counted when it is on an `Income` or `Expense` account and itself meets every one of these
dimensions the filter sets:
- categories (`category`, folders of kind `Income` or `Expense`): the posting is on one of them;
- assets: the posting is in one of them;
- subjects: the posting has one of them;
- tags: the entry or the posting itself has one of them;
- amount: the posting's absolute amount is within the range.

Search, period, kind and accounts describe the entry and SHALL NOT restrict its postings further.

#### Scenario: One line of a split receipt
- **GIVEN** an entry with Mono Black −1 000 UAH, Продукти +700 UAH and Побут +300 UAH
- **WHEN** a member reads the totals with `category=<Побут>`
- **THEN** the only row is Побут 300 UAH

#### Scenario: Spending from chosen accounts
- **GIVEN** that entry, and one with Privat −500 UAH and Продукти +500 UAH
- **WHEN** a member reads the totals with `account=<Mono Black>`
- **THEN** the rows are Продукти 700 UAH and Побут 300 UAH

#### Scenario: Subject on one line
- **GIVEN** an entry with Mono Black −1 000 UAH, Ремонт +600 UAH with the subject «Квартира» and Продукти +400 UAH
- **WHEN** a member reads the totals with `subject=<Квартира>`
- **THEN** the only row is Ремонт 600 UAH

#### Scenario: Tag on the entry or on the line
- **GIVEN** an entry tagged `trip=lviv` with Кафе +300 UAH and Готель +2 000 UAH, and an untagged entry with Кафе +100 UAH tagged `trip=lviv` and Продукти +400 UAH
- **WHEN** a member reads the totals with `tag=trip=lviv`
- **THEN** the rows are Кафе 400 UAH and Готель 2 000 UAH

### Requirement: Comparison period
The query SHALL take an optional comparison: `compare=previous`, or `compareFrom` and `compareTo`
(dates `YYYY-MM-DD` with a four-digit year, both inclusive, given together, `compareFrom` ≤
`compareTo`, not with `compare`). Invalid parameters SHALL be reported together with those of the
ledger filter as `ValidationFailed` (400), each naming its parameter. The compared sums use the same
filter with the compared period in place of its own, in the wallet's zone.

`previous` SHALL be:

| Period | Previous |
| --- | --- |
| `today` | yesterday |
| `this-week` | the same weekdays of the week before |
| `this-month`, `this-year` | the same days of the month or year before, from its first day; a day that month lacks is its last day |
| `last-month`, `last-year` | the month or year before it |
| `last-30-days` | the 30 days before them |
| `from`–`to` of whole calendar months | as many whole months before them |
| any other `from`–`to` | as many days right before them |

With no period, or a range with an open end, there is no previous period: `compare=previous` SHALL
return `compared` null, not an error.

#### Scenario: This month against the same days of the last one
- **GIVEN** it is 2026-12-13 in the wallet's zone
- **WHEN** a member reads the totals with `period=this-month&compare=previous`
- **THEN** `period` is 2026-12-01 – 2026-12-13 and `compared` 2026-11-01 – 2026-11-13

#### Scenario: Shorter previous month
- **GIVEN** it is 2026-03-31
- **WHEN** a member reads the totals with `period=this-month&compare=previous`
- **THEN** `compared` is 2026-02-01 – 2026-02-28

#### Scenario: Whole months and other ranges
- **WHEN** a member compares `from=2026-10-01&to=2026-11-30` and `from=2026-11-10&to=2026-11-19` with the previous period
- **THEN** `compared` is 2026-08-01 – 2026-09-30 and 2026-10-31 – 2026-11-09

#### Scenario: Category only in the compared period
- **GIVEN** «Подарунки» has 900 UAH in November and nothing in December
- **WHEN** a member reads December compared with November
- **THEN** the row Подарунки has `amount` 0 and `comparedAmount` 900

#### Scenario: Invalid comparison
- **WHEN** a member reads the totals with `compare=previous&compareFrom=2026-11-01` and `amountMin=-5`
- **THEN** the response is `400` with `ValidationFailed` naming `compareFrom`, `compareTo` and `amountMin`

### Requirement: Analytics screen
«Аналітика» (`/analytics`) SHALL show the totals by category of the current wallet, per the approved
mockups (`design/analytics/`):
- a summary per asset: «Доходи», «Витрати» and «Результат» (income minus expenses), each with the
  compared sum;
- «Витрати» and «Доходи» as trees of folders and categories in the wallet's order, each row with the
  sum of the period, the compared sum and the difference; a folder shows the sums of everything in
  it and can be collapsed; folders and categories without sums are not shown; a retired category is
  marked «архів»;
- one line per asset within a row, in the wallet's asset order.

Income and expenses SHALL both read as positive amounts, a sum of the opposite sign as negative. The
difference is the change in whole percent of the compared sum; when the compared sum is zero or
negative there is no percentage and «—» is shown. The meaning of a difference SHALL NOT be carried
by colour alone. The dates of both periods SHALL be shown above the sums.

Loading, failure with a retry, and emptiness are shown by the shared patterns; with no sums for the
filter the screen offers to reset it. The screen works on wide, tablet and phone layouts, in light
and dark themes, and by keyboard.

#### Scenario: Month by category
- **GIVEN** «Продукти» in the folder «Їжа» has 1 000 UAH this month and 800 UAH in the same days of the last one, and «Кафе» in it has 500 UAH and nothing
- **WHEN** a member opens «Аналітика»
- **THEN** «Їжа» shows 1 500 ₴, 800 ₴ and +88 %, «Продукти» 1 000 ₴, 800 ₴ and +25 %, and «Кафе» 500 ₴, 0 ₴ and «—»

#### Scenario: Two assets stay apart
- **GIVEN** «Подорожі» has 3 000 UAH and 120 EUR in the period
- **WHEN** a member opens «Аналітика»
- **THEN** its row shows 3 000 ₴ and 120 € on separate lines, and the summary has separate figures for UAH and EUR

### Requirement: Analytics filter and address
The screen SHALL use the ledger filter panel with all its dimensions, the chips and the address rules
of `wallets-ledger-filter`. With no period in the address it SHALL show «Цей місяць». The comparison
is chosen on the screen: «Попередній період» (the default), «Свої дати» or «Без порівняння», kept in
the address as nothing, `compareFrom` and `compareTo`, or `compare=none`. Without a comparison the
compared sums and differences are not shown; when there is no previous period the screen says so.
An invalid comparison in the address is dropped from it.

#### Scenario: Shared link
- **WHEN** a member picks «Минулий місяць», the account «Mono Black» and «Без порівняння», and reloads the page
- **THEN** the same totals are shown, without a comparison

#### Scenario: Default period
- **WHEN** a member opens `/analytics`
- **THEN** the sums of the current month are shown next to the same days of the last one, with the dates of both

### Requirement: From a sum to its entries
A category's sum in an asset SHALL link to «Операції» with the screen's filter, the period of that
sum, and the category and asset of that sum in place of the filter's categories (with the folders of
categories) and assets (with the folders of assets). The compared sum links with the compared dates.
On the phone layout, where the compared sum is a note under the sum, only the sum of the period is a
link. A sum of zero is not a link.

#### Scenario: Entries behind a sum
- **GIVEN** the screen is filtered by the account «Mono Black» with the default period
- **WHEN** a member opens the 1 000 ₴ of «Продукти»
- **THEN** «Операції» opens with this month, Mono Black, Продукти and UAH in the filter and lists the entries of that sum

#### Scenario: Entries behind a compared sum
- **WHEN** a member opens the compared 800 ₴ of «Продукти»
- **THEN** «Операції» opens with the dates of the compared period
