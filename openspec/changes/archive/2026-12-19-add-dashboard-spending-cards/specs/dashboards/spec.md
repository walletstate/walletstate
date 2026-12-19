## ADDED Requirements

### Requirement: Saved ledger filter of a card
A card's `filter` SHALL hold the parameters of the ledger filter (`wallets-ledger-filter`) under
their names and with their rules: `q`, `period`, `from`, `to`, `amountMin` and `amountMax` are
optional; `kind`, `account`, `category`, `asset`, `subject`, `folder` and `tag` are lists that
SHALL be sent, an empty list meaning a dimension that is not set. A missing list SHALL be refused
as required, never read as an empty one. Repeated values are stored once.

A filter SHALL have a period: `period`, or `from`, or `to`; without any, `filter.period` is
reported as required. A relative `period` is stored as such and resolved each time the card is
shown, in the wallet's zone.

Violations SHALL be reported with those of the other fields as `ValidationFailed` (Invalid, 400)
under the parameter's path, for example `cards[1].content.filter.amountMax`.

#### Scenario: Relative period stays relative
- **GIVEN** a card with `period` `this-month` saved in November 2026
- **WHEN** a member opens the dashboard on 5 December 2026
- **THEN** the card shows 1–5 December 2026

#### Scenario: Invalid filter
- **WHEN** a member saves a card whose filter has `period` `this-month`, `from` `2026-11-01` and `amountMin` `-5`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.from` and `cards[0].content.filter.amountMin`, and nothing is stored

#### Scenario: Omitted list
- **WHEN** a card is sent with a filter without `account`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.account` as required

#### Scenario: No period
- **WHEN** a card is sent with a filter without `period`, `from` and `to`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.period` as required

### Requirement: Income and expenses card
«Витрати й доходи» SHALL show, from `GET /api/analytics/categories` with the card's filter, the
income, the expenses and the result (income minus expenses) of the period per asset, in the
wallet's asset order and with the signs of «Аналітика». Amounts in different assets SHALL NOT be added.

With `compare` `Previous` each figure also has the sum of the previous period as
`wallets-analytics` defines it, and income and expenses the difference in whole percent by the
rules of «Аналітика» («—» when there is none). When the period has no previous one the card SHALL
say so and show the sums alone. The meaning of a difference or of a result SHALL NOT be carried by
colour alone.

#### Scenario: Month against the previous one
- **GIVEN** it is 13 December, and this month has income 40 000 UAH and expenses 12 000 UAH against 40 000 and 10 000 on 1–13 November
- **WHEN** a member opens a dashboard with a card of «Цей місяць»
- **THEN** it shows income 40 000 ₴ (0 %), expenses 12 000 ₴ (+20 %) and the result +28 000 ₴ against +30 000 ₴

#### Scenario: Two assets
- **GIVEN** expenses of 3 000 UAH and 120 EUR in the period
- **WHEN** a member opens the dashboard
- **THEN** the card shows UAH and EUR as separate groups

#### Scenario: Open period
- **GIVEN** a card from 1 January 2026 without an end, with `compare` `Previous`
- **WHEN** a member opens the dashboard
- **THEN** the sums are shown without a comparison and the card says that there is no previous period

### Requirement: Top categories card
«Топ категорій» SHALL rank the expense or the income categories (`side`) of the card's filter by
their sum of the period, for each asset on its own, largest first; equal sums keep the wallet's
order of categories. With `groupBy` `Folders` a row is a top-level folder with everything in it, or a
category outside folders. At most `limit` rows are shown per asset, and the rest as one row
«Решта» with their number, sum and share.

A row's share SHALL be its part of the **sum of the positive rows** of that asset, in whole percent («<1 %»
for a smaller one). A row whose sum is negative (refunds above spending) is not ranked and has no
share; the card names it and its sum apart. The asset's heading shows the total of all its rows,
the negative ones included, as «Аналітика» does. Rows with a sum of zero are left out. A retired
category is marked «архів».

#### Scenario: Top of expenses
- **GIVEN** this month Продукти 5 000 UAH, Житло 3 000 UAH, Кафе 1 500 UAH and Таксі 500 UAH
- **WHEN** a member opens a card with `limit` 3
- **THEN** it shows Продукти 50 %, Житло 30 %, Кафе 15 % and «Решта» with 1 category, 500 ₴ and 5 %

#### Scenario: Refund above spending
- **GIVEN** Продукти 1 000 UAH, Кафе 1 000 UAH and Одяг −500 UAH
- **WHEN** a member opens the card
- **THEN** Продукти and Кафе have 50 % each, Одяг is named apart with −500 ₴, and the total is 1 500 ₴

#### Scenario: Several assets
- **GIVEN** Подорожі with 3 000 UAH and 120 EUR, and Продукти with 1 000 UAH
- **WHEN** a member opens the card
- **THEN** UAH lists Подорожі 75 % and Продукти 25 %, and EUR lists Подорожі 100 %

#### Scenario: By folder
- **GIVEN** Продукти 1 000 UAH and Кафе 500 UAH in the folder «Їжа», and Таксі 500 UAH outside folders
- **WHEN** a member opens a card with `groupBy` `Folders`
- **THEN** it lists Їжа 1 500 ₴ with 75 % and Таксі 500 ₴ with 25 %

### Requirement: Filter of a card on the dashboard
A card with a filter SHALL name its period (the name of a preset, or the dates) with the dates it
covers. When the filter sets anything else, the card SHALL say by what it is narrowed: the first
two values as the filter chips name them and the number of the others.

It SHALL link to «Аналітика» with its filter and comparison, and to «Операції» with its filter.
In «Топ категорій» a category's row links to «Операції» as its sum in «Аналітика» does, and a
folder's row to the entries of the categories it sums, in that asset. Both screens then show the
same figures or the entries behind them. A preview has no links.

#### Scenario: Narrowed card
- **GIVEN** a card of «Цей місяць» with the account «Mono Black», the category «Кафе» and the tag `trip=lviv`
- **WHEN** a member opens the dashboard
- **THEN** it reads «Цей місяць» with its dates, «Рахунок: Mono Black», «Категорія: Кафе» and that there is 1 more

#### Scenario: From the card to the analytics
- **WHEN** a member follows «Аналітика» on that card
- **THEN** «Аналітика» opens with the same period, account, category and tag, and the same sums

#### Scenario: Folder narrowed by the filter
- **GIVEN** a card by folders whose filter has only the category «Кафе» of the folder «Їжа»
- **WHEN** a member follows the row «Їжа»
- **THEN** «Операції» lists entries of «Кафе», not of the other categories of «Їжа»

## MODIFIED Requirements

### Requirement: Card types
`content` SHALL be one of the types below, told apart by its field `type`. An unknown `type` is a
malformed body (`InvalidRequest`, 400).

| `type` | Settings |
| --- | --- |
| `NetWorth` | `accounts`, `folders`; `currencies`: 0–3 distinct asset ids, none meaning the wallet's reporting currency |
| `Balances` | `accounts`, `folders`; `currency`: an optional asset id to value the lines in |
| `IncomeExpenses` | `filter` (**Saved ledger filter of a card**); `compare`: `Previous` or `None` |
| `TopCategories` | `filter`; `side`: `Expenses` or `Income`; `groupBy`: `Categories` or `Folders`; `limit`: 3–10 |

`accounts` and `folders` are the accounts dimension of the ledger filter
(`wallets-ledger-filter`): each at most 50 distinct ids, a folder standing for every account in
it and its sub-folders when the card is shown. With both empty the card covers every `Asset` and
`Liability` account.

Ids in a card, those of a `filter` included, SHALL NOT be checked against the wallet: an id that is
not in the current wallet (unknown, deleted or of another wallet) is stored and matches nothing
when the card is shown, as in the ledger filter. Further types SHALL be addable without changing
stored cards.

#### Scenario: Too many currencies
- **WHEN** a member saves a `NetWorth` card with four currencies
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.currencies`

#### Scenario: Id outside the wallet
- **WHEN** a member of W saves a `Balances` card with an account of wallet X
- **THEN** the dashboard is saved, and showing the card reveals nothing of X

#### Scenario: Category outside the wallet
- **WHEN** a member of W saves a `TopCategories` card with a category of wallet X
- **THEN** the dashboard is saved, and showing the card reveals nothing of X

#### Scenario: Limit out of range
- **WHEN** a member saves a `TopCategories` card with `limit` 11
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.limit`

### Requirement: Card editor
Adding or setting up a card SHALL open an editor with the card's type, the settings of that type,
an optional title, the width and height, and a live preview that shows the wallet's real data as the
card would. Accounts and folders are chosen in the same tree as in the ledger filter, retired
accounts included; currencies among the wallet's currencies. Without a title the card is named by
its type.

For a card with a filter the editor SHALL offer the filter panel of `wallets-ledger-filter` with
all its dimensions. A new card has the period «Цей місяць», compares with the previous period, and
ranks 5 expense categories. Removing the period or choosing «Скинути» returns to «Цей місяць».

Changing the type SHALL keep the title, the size and what the types share: the whole filter
between two types with a filter, otherwise the chosen accounts and folders of accounts, those that
no longer exist included. A new card takes the usual size of its type until a member chooses a width or
height.

Values of the filter that no longer exist SHALL be named in the editor and can be removed one by
one. A saved filter that cannot be read any more SHALL be said to be replaced by «Цей місяць» before the card is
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

### Requirement: Card states
Each card SHALL load on its own and show its own loading and failure with a retry, so one card's
failure leaves the others working. When accounts or folders were chosen and none of them exists any
more, the card SHALL say so and offer to set it up; it SHALL NOT show the whole wallet instead.

A card with a filter SHALL say so too when the filter can match nothing because of what no longer
exists: a folder of the filter is gone, or every value of its accounts, categories, assets or
subjects is. When the filter matches but there are no sums, the card SHALL say that the period has
no income or expenses.

#### Scenario: One card fails
- **GIVEN** a dashboard with «Чиста вартість» and «Баланси» where reading the valuation fails
- **WHEN** a member opens it
- **THEN** «Чиста вартість» shows the failure with «Спробувати ще раз» and «Баланси» its lines

#### Scenario: Chosen folder was deleted
- **GIVEN** a «Чиста вартість» card of only the folder «Старі картки», which was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that its accounts no longer exist and shows no sum

#### Scenario: Folder of a filter was deleted
- **GIVEN** a «Витрати й доходи» card filtered by the folders «MonoBank» and «Старі картки», which was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that a part of its filter no longer exists, offers to set it up and shows no sums

#### Scenario: Month without entries
- **GIVEN** a card of «Цей місяць» on the first day of a month without entries
- **WHEN** a member opens the dashboard
- **THEN** the card says that there are no income or expenses in the period
