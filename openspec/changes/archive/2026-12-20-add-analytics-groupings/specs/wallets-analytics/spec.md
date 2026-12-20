## ADDED Requirements

### Requirement: Account of a sum
In the totals by account every counted posting SHALL belong to exactly one of: an account, «several accounts» or
«no account». The **accounts of an entry** are its `Asset`, `Liability` and `Equity` accounts without a system role, each with the
sum of its postings per asset. The account of a counted posting is looked for among them in this order, and the first
step that finds any decides:

1. those whose sum in the posting's asset has the opposite sign to the posting;
2. those with a sum of the opposite sign in any asset;
3. all of them.

One account found is the account of the posting; more than one is «several accounts»; an entry without such accounts
is «no account». An amount SHALL never be split between accounts or counted twice.

#### Scenario: Paid from one account
- **GIVEN** an entry with Mono Black −1 000 UAH, Продукти +700 UAH and Побут +300 UAH
- **WHEN** a member reads the totals by account of its period
- **THEN** the only row is Mono Black, `Expense`, 1 000 UAH

#### Scenario: Fee of a transfer
- **GIVEN** a transfer with Mono Black −1 010 UAH, Privat +1 000 UAH and Комісії +10 UAH
- **WHEN** a member reads the totals by account
- **THEN** the 10 UAH are on Mono Black

#### Scenario: Tax taken from income
- **GIVEN** an entry with Зарплата −40 000 UAH, Податки +8 000 UAH and Mono Black +32 000 UAH
- **WHEN** a member reads the totals by account
- **THEN** Mono Black has `Income` −40 000 UAH and `Expense` 8 000 UAH

#### Scenario: Paid in another currency
- **GIVEN** an entry with Mono Black −5 000 UAH, Конвертація +5 000 UAH and −100 EUR, and Подорожі +100 EUR
- **WHEN** a member reads the totals by account
- **THEN** the row is Mono Black, `Expense`, 100 EUR

#### Scenario: Refund
- **GIVEN** an entry with Одяг −500 UAH and Mono Black +500 UAH
- **WHEN** a member reads the totals by account
- **THEN** Mono Black has `Expense` −500 UAH

#### Scenario: Paid from two accounts
- **GIVEN** an entry with Mono Black −600 UAH, «Готівка» −400 UAH and Ресторани +1 000 UAH
- **WHEN** a member reads the totals by account
- **THEN** the 1 000 UAH are in the row of several accounts, and neither Mono Black nor «Готівка» has any of them

#### Scenario: No account of the wallet's own
- **GIVEN** an entry with Нерозібране −200 UAH and Кафе +200 UAH
- **WHEN** a member reads the totals by account
- **THEN** the 200 UAH are in the row without an account

### Requirement: Totals by account
`GET /api/analytics/accounts` (wallet route) SHALL take the parameters of `GET /api/analytics/categories` with the same
rules, and return `{ period, compared, rows }` with the same `period` and `compared`. `rows` holds
`{ source, account, type, asset, amount, comparedAmount }`: the sum of the counted postings per **Account of a sum**,
`type` of their category (`Income` or `Expense`) and asset. `source` is `Account`, `Several` or `None`; `account` is null
exactly when `source` is not `Account`. Signs, zero rows, `comparedAmount` and **Sums in one currency** are as in the
totals by category. Rows are ordered by source in that order, account, type (`Income` first), then asset.

For the same parameters the rows SHALL add up, per `type` and asset, to the totals by category. The filter selects
entries and counted postings as before: `account` selects entries by any of their postings, so a row of another account is possible.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400);
`AssetNotFound` (NotFound, 404) for an `in` the wallet cannot see.

#### Scenario: Adds up to the categories
- **GIVEN** entries of every scenario of **Account of a sum**, in several assets, some without a price
- **WHEN** a member reads both totals with the same filter, comparison and `in`
- **THEN** the sums per type and asset are equal, in the period and in the compared one

#### Scenario: Account only in the compared period
- **GIVEN** Privat paid 900 UAH in November and nothing in December
- **WHEN** a member reads December compared with November
- **THEN** Privat has `amount` 0 and `comparedAmount` 900

#### Scenario: Totals by account of another wallet
- **WHEN** a member of W reads the totals with `account=<an account of wallet X>`
- **THEN** the response is `200` with no rows, and no amount of X is ever included

### Requirement: Totals by subject
`GET /api/analytics/subjects` (wallet route) SHALL be the same with rows
`{ subject, type, asset, amount, comparedAmount }`, summed per subject of the counted posting itself; `subject` is null for
postings without one. A subject on another posting of the entry does not count. Rows are ordered by subject, those without one
last, then type (`Income` first) and asset. The rows SHALL add up to the totals by category in the same way.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400);
`AssetNotFound` (NotFound, 404).

#### Scenario: Lines with and without a subject
- **GIVEN** an entry with Mono Black −1 000 UAH, Ремонт +600 UAH with the subject «Квартира» and Продукти +400 UAH
- **WHEN** a member reads the totals by subject
- **THEN** «Квартира» has `Expense` 600 UAH and the row without a subject 400 UAH

#### Scenario: A subject that earns and costs
- **GIVEN** «Квартира» has rent of −15 000 UAH on an income category and +600 UAH on «Ремонт»
- **WHEN** a member reads the totals by subject
- **THEN** it has a row `Income` −15 000 UAH and a row `Expense` 600 UAH

#### Scenario: Totals by subject of another wallet
- **WHEN** a member of W reads the totals with `subject=<a subject of wallet X>`
- **THEN** the response is `200` with no rows

### Requirement: Grouping on the analytics screen
«Доходи й витрати» SHALL offer the grouping «Категорії» (the default), «Рахунки» or «Об'єкти», per the approved mockups
(`design/analytics-groupings/`). It is kept in the address as nothing, `groupBy=accounts` or `groupBy=subjects`; another value is
dropped from it. The grouping SHALL change only the tables «Витрати» and «Доходи»: the filter, the comparison, the currency, the chart and
the summary stay, and the summary is equal in every grouping. Switching to «Чиста вартість» and back keeps it.

With «Рахунки» and «Об'єкти» each table is the tree of the wallet's folders of accounts or of subjects, with the rows, columns,
assets and marks of the tables by category. After the tree come «Кілька рахунків» and «Без рахунку», or «Без об'єкта», when they have
sums. The screen SHALL say in a short note how a sum gets its account.

In every grouping «Згорнути все» SHALL collapse all folders, so that the top-level folders remain as the sums by folder, and
«Розгорнути все» SHALL open them. Neither is offered without folders in the tables. Which folders are collapsed is not in the address.

A sum of an account or a subject SHALL link to «Операції» like a category's sum, with the account or the subject in place of the filter's
accounts or subjects (with the folders of that kind), and the filter's categories kept. The list holds every entry of the sum and may hold
others of that account or subject, such as transfers. Sums of «Кілька рахунків», «Без рахунку» and «Без об'єкта» are not links.

#### Scenario: Spending by account
- **GIVEN** Mono Black and Mono White in the folder «MonoBank» paid 1 000 UAH and 500 UAH this month, and 300 UAH were paid from two accounts
- **WHEN** a member chooses «Рахунки»
- **THEN** «Витрати» shows «MonoBank» 1 500 ₴ with both accounts in it, then «Кілька рахунків» 300 ₴, and the total 1 800 ₴ as with «Категорії»

#### Scenario: Grouping in a link
- **WHEN** a member chooses «Об'єкти», reloads the page, opens «Чиста вартість» and returns
- **THEN** the sums are still by subject

#### Scenario: Only the folders
- **WHEN** a member chooses «Згорнути все»
- **THEN** each table shows the top-level folders with their sums and what is in no folder, and «Розгорнути все» is offered

#### Scenario: Entries of an account
- **GIVEN** the screen is grouped by «Рахунки» and filtered by the category «Кафе»
- **WHEN** a member opens the sum of Mono Black
- **THEN** «Операції» opens with the period, Mono Black and «Кафе» in the filter

#### Scenario: Wallet without subjects
- **WHEN** a member of a wallet without subjects chooses «Об'єкти»
- **THEN** each table shows only «Без об'єкта», with the sums of the total
