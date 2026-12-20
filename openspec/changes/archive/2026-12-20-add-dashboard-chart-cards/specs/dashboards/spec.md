## ADDED Requirements

### Requirement: Net worth over time card
«Чиста вартість у часі» SHALL draw the answer of `GET /api/analytics/net-worth` for the card's accounts, period,
step and currency as the line of **Charts** (`wallets-analytics`). Above the line are the last value and its change since the
opening one, by the rules of the tab «Чиста вартість» in «Аналітика». What has no price at the last point SHALL be listed as
«не враховано» with its date; a marked point that lacks something SHALL say in the readout that not everything is counted.

#### Scenario: A year of net worth
- **GIVEN** the net worth was 200 000 UAH at the end of 2025 and is 250 000 UAH now, and a card with the period «Цей рік»
- **WHEN** a member opens the dashboard
- **THEN** it shows 250 000 ₴, +50 000 ₴ and +25 % since 31.12.2025, and the line by months

#### Scenario: The same as the figure beside it
- **GIVEN** a «Чиста вартість» and a «Чиста вартість у часі» card of the same accounts in UAH
- **WHEN** a member opens the dashboard
- **THEN** the figure of the first equals the last value of the second

#### Scenario: Chosen folder of a chart was deleted
- **GIVEN** a «Чиста вартість у часі» card of only the folder «Старі картки», which was deleted
- **WHEN** a member opens the dashboard
- **THEN** the card says that its accounts no longer exist and draws no line

### Requirement: Income and expenses over time card
«Витрати й доходи в часі» SHALL draw the answer of `GET /api/analytics/income-expenses` for the card's filter, step and
currency as the bars of **Charts**: pairs with `show` `Both`, one bar per step with `Expenses` or `Income`. What has no
price on the shown side SHALL be listed as «не враховано» for the whole period. When every point of the shown side is zero and nothing is left without a price,
the card SHALL say that there are none in the period.

#### Scenario: Expenses of a category by months
- **GIVEN** «Кафе» with 500 UAH in October, 700 UAH in November and 300 UAH by 13 December
- **WHEN** a member opens a card filtered by «Кафе» from 1 October to 31 December with `show` `Expenses` and `step` `month`
- **THEN** it draws 500, 700 and 300, December marked as unfinished, and no income

#### Scenario: Equal to the sums beside it
- **GIVEN** a «Витрати й доходи» and a «Витрати й доходи в часі» card with the same filter in UAH
- **WHEN** a member opens the dashboard
- **THEN** the income and the expenses of all bars add up to the sums of the first

### Requirement: Charts in cards
A chart in a card SHALL fill the height the card leaves it, and keep a readable least height below which the card
scrolls; on a phone it has a height of its own. It SHALL keep the keyboard, the readout and the table of **Charts**; where the result
does not fit the readout, the table still has it. Marking a point SHALL NOT change the size of the drawing. The readout, the table and the
mark belong to the card on the screen and are not saved. A refresh after a write SHALL keep the former drawing until the answer comes.

Cards that ask the same question SHALL share one request.

#### Scenario: Making a chart taller
- **GIVEN** a dashboard in edit mode with a chart card 3 rows high
- **WHEN** a member makes it 5 rows high
- **THEN** the chart is drawn taller in the new space, without a gap under it and without scrolling

#### Scenario: Narrow card
- **WHEN** a chart of 12 months is in a card of width 3
- **THEN** it is drawn without scrolling sideways, some labels of the months are left out, and every month can still be marked

## MODIFIED Requirements

### Requirement: Card types
`content` SHALL be one of the types below, told apart by its field `type`. An unknown `type` is a
malformed body (`InvalidRequest`, 400).

| `type` | Settings |
| --- | --- |
| `NetWorth` | `accounts`, `folders`; `currencies`: 0–3 distinct asset ids, none meaning the wallet's reporting currency |
| `Balances` | `accounts`, `folders`; `currency`: an optional asset id to value the lines in |
| `IncomeExpenses` | `filter` (**Saved ledger filter of a card**); `compare`: `Previous` or `None`; `currency`: an optional asset id, none meaning each asset on its own |
| `TopCategories` | `filter`; `side`: `Expenses` or `Income`; `groupBy`: `Categories` or `Folders`; `limit`: 3–10; `currency`: as of `IncomeExpenses` |
| `Entries` | `filter`, whose period is optional; `limit`: 3–20 |
| `Unsorted` | none |
| `UpcomingPayments` | `subjects`, `folders`; `days`: `30`, `90`, `180` or `365`; `limit`: 3–20 |
| `NetWorthTrend` | `accounts`, `folders`; `period`, or `from` and `to`, by the rules of the ledger filter, one of them required; `step`; `currency` |
| `IncomeExpensesTrend` | `filter`; `show`: `Both`, `Expenses` or `Income`; `step`; `currency` |

In the two types of charts `step` is optional: `day`, `week`, `month`, `quarter` or `year`, none meaning the
one the server picks; `currency` is an optional asset id, none meaning the wallet's reporting currency.

`accounts` and `folders` are the accounts dimension of the ledger filter
(`wallets-ledger-filter`): each at most 50 distinct ids, a folder standing for every account in
it and its sub-folders when the card is shown. With both empty the card covers every `Asset` and
`Liability` account. `subjects` and `folders` of `UpcomingPayments` are the subjects dimension in the
same way; with both empty the card covers every deposit and holding of the wallet. Every list SHALL be
sent; a missing one is refused as required.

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

#### Scenario: Days that are not offered
- **WHEN** a member saves an `UpcomingPayments` card with `days` 45 and `limit` 2
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.days` and `cards[0].content.limit`

#### Scenario: Omitted subjects
- **WHEN** an `UpcomingPayments` card is sent without `subjects`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.subjects` as required

#### Scenario: Cards stored before
- **GIVEN** a dashboard saved before these types existed
- **WHEN** a member lists dashboards
- **THEN** its cards are returned as they were saved

#### Scenario: Sums stored without a currency
- **GIVEN** an `IncomeExpenses` and a `TopCategories` card stored before they had the setting `currency`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** both are returned without a currency and show each asset on its own, as before

#### Scenario: Chart without a period
- **WHEN** a member saves a `NetWorthTrend` card without `period`, `from` and `to` and with `step` `decade`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.period` as required and `cards[0].content.step`

#### Scenario: Currency outside the wallet
- **WHEN** a member of W saves a chart card whose `currency` is a custom asset of wallet X
- **THEN** the dashboard is saved, and the card says that its currency is not available and reveals nothing of X

### Requirement: Saved ledger filter of a card
A card's `filter` SHALL hold the parameters of the ledger filter (`wallets-ledger-filter`) under
their names and with their rules: `q`, `period`, `from`, `to`, `amountMin` and `amountMax` are
optional; `kind`, `account`, `category`, `asset`, `subject`, `folder` and `tag` are lists that
SHALL be sent, an empty list meaning a dimension that is not set. A missing list SHALL be refused
as required, never read as an empty one. Repeated values are stored once.

The filter of `IncomeExpenses`, `TopCategories` and `IncomeExpensesTrend` SHALL have a period: `period`, or `from`, or `to`;
without any, `filter.period` is reported as required. The filter of `Entries` MAY have none, which
means all dates. A relative `period` is stored as such and resolved each time the card is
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
- **WHEN** an `IncomeExpenses` card is sent with a filter without `period`, `from` and `to`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.filter.period` as required

#### Scenario: Entries of all dates
- **WHEN** a member saves an `Entries` card whose filter has only an account
- **THEN** the dashboard is saved, and the card lists the latest entries of that account whatever their date

### Requirement: Card editor
Adding or setting up a card SHALL open an editor with the card's type, the settings of that type,
an optional title, the width and height, and a live preview that shows the wallet's real data as the
card would. Accounts and folders are chosen in the same tree as in the ledger filter, retired
accounts included; currencies among the wallet's currencies. Without a title the card is named by
its type.

For a card with a filter the editor SHALL offer the filter panel of `wallets-ledger-filter` with
all its dimensions. A new card of sums has the period «Цей місяць», compares with the previous period,
ranks 5 expense categories and is in the reporting currency when the wallet has one. A new chart has the period «12 місяців», the step
«Автоматично», the reporting currency, and shows both income and expenses. Removing the period or choosing «Скинути» returns to
the period a new card of the type has. A
new «Операції» card has an empty filter and 5 rows; its period can be removed, and «Скинути» empties
the filter.

For «Найближчі виплати» the editor SHALL offer the tree of the wallet's deposits and holdings with
their folders, and those chosen before that are neither any more; a new card covers all of them, 90
days ahead, with 5 rows. «Нерозібране» has no settings besides the title and the size.

A card of sums SHALL offer the wallet's currencies and «Кожна окремо»; a chart the wallet's currencies and the
steps that give at most 400 points for its period, the chosen one always among them. «Чиста вартість у часі» offers only the period
and the accounts with their folders.

Changing the type SHALL keep the title, the size and what the types share: the whole filter
between two types with a filter, otherwise the chosen accounts and folders of accounts, those that
no longer exist included. Types with a period share it, the two charts their step, and cards of sums and charts their currency. A period
that the member did not choose becomes the one a new card of the new type has, and so does a missing one when the new type requires it.
Settings the new type does not have SHALL be kept until the editor closes, so that returning to the
former type shows them again. A new card takes the usual size of its type until a member chooses a width or
height.

Values of the filter that no longer exist SHALL be named in the editor and can be removed one by
one. A saved filter that cannot be read any more SHALL be said to be replaced by the period of a new card before the card is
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

#### Scenario: Through a type without settings
- **GIVEN** the editor of an «Операції» card filtered by the account «Mono Black»
- **WHEN** a member changes the type to «Нерозібране», and then to «Витрати й доходи»
- **THEN** the filter has the account «Mono Black» and the period «Цей місяць»

#### Scenario: Adding a chart
- **GIVEN** «Огляд» in edit mode and the reporting currency UAH
- **WHEN** a member adds «Чиста вартість у часі» and picks the folder «Банки»
- **THEN** the preview draws the last 12 months of «Банки» by months in UAH, and after «Готово», «Зберегти» and a reload the card shows the same

#### Scenario: From sums to a chart
- **GIVEN** the editor of a new «Витрати й доходи» card where only the category «Кафе» was chosen
- **WHEN** a member changes the type to «Витрати й доходи в часі»
- **THEN** the chart is of «Кафе» over the last 12 months, not of this month

### Requirement: Card states
Each card SHALL load on its own and show its own loading and failure with a retry, so one card's
failure leaves the others working. When accounts or folders were chosen and none of them exists any
more, the card SHALL say so and offer to set it up; it SHALL NOT show the whole wallet instead.

A card with a filter SHALL say so too when the filter can match nothing because of what no longer
exists: a folder of the filter is gone, or every value of its accounts, categories, assets or
subjects is. When the filter matches but there are no sums, the card SHALL say that the period has
no income or expenses; «Операції» says that there are no entries for its filter, or, when the filter is
empty, that the wallet has none yet.

When folders or subjects of «Найближчі виплати» were chosen and none of them exists any more, the card
SHALL say so and offer to set it up. A card whose currency the wallet cannot see any more SHALL say so and offer to set it up. A chart without a
currency in a wallet without a reporting one SHALL offer to choose one. A chart whose step gives more than
400 points for its period SHALL say so and offer to set it up. «Чиста вартість у часі» without points SHALL say
that there is nothing to show yet, and for a period that has not started, that it has not.

A card that reads several sources SHALL show the failure when any
of them fails, never a part as if it were all.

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

#### Scenario: No entries for the filter
- **GIVEN** an «Операції» card filtered by the tag `trip=lviv`, which no entry has
- **WHEN** a member opens the dashboard
- **THEN** the card says that there are no entries for its filter

#### Scenario: Deposits fail to load
- **GIVEN** a «Найближчі виплати» card and reading the deposits fails while the holdings are read
- **WHEN** a member opens the dashboard
- **THEN** the card shows the failure with «Спробувати ще раз» and no payments

#### Scenario: Step too small for the period
- **GIVEN** a chart from 1 November 2025 without an end and with the step `day`
- **WHEN** a member opens the dashboard on 13 December 2026, when it would have 408 points
- **THEN** the card says that the step is too small for its period and offers to set it up

### Requirement: Income and expenses card
«Витрати й доходи» SHALL show, from `GET /api/analytics/categories` with the card's filter, the
income, the expenses and the result (income minus expenses) of the period per asset, in the
wallet's asset order and with the signs of «Аналітика». Amounts in different assets SHALL NOT be added.

With a `currency` the sums SHALL be those of the query with `in` (**Sums in one currency** of `wallets-analytics`): one
group in that currency. What has no price SHALL be listed as «не враховано», the income and the expenses of an
asset told apart, and never counted as zero.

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

#### Scenario: In one currency
- **GIVEN** expenses of 3 000 UAH and, on days when 1 EUR is 50 UAH, 120 EUR, and 2 units of a custom asset without a price
- **WHEN** a member opens the dashboard with a card in UAH
- **THEN** expenses are 9 000 ₴, and the card lists the 2 units as not counted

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

With a `currency` the sums SHALL be those of the query with `in`: one ranking in that currency, whose total and shares cover only
what has a price. What has none SHALL be listed per asset as «не враховано».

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

#### Scenario: One ranking in one currency
- **GIVEN** Подорожі with 3 000 UAH and 120 EUR at 50 UAH, and Продукти with 3 000 UAH
- **WHEN** a member opens the card in UAH
- **THEN** it lists Подорожі 9 000 ₴ with 75 % and Продукти 3 000 ₴ with 25 %

### Requirement: Filter of a card on the dashboard
A card with a filter SHALL name its period (the name of a preset, or the dates) with the dates it
covers. When the filter sets anything else, the card SHALL say by what it is narrowed: the first
two values as the filter chips name them and the number of the others.

«Операції» names its period without the dates of a preset, and «За весь час» when it has none.

A card SHALL link to «Операції» with its filter, and a card of sums also to «Аналітика» with its
filter and comparison, and with the card's currency (`in=<assetId>`) or each asset on its own (`in=own`), as the card shows them.
«Витрати й доходи в часі» links to «Аналітика» with its step too and without a comparison. «Чиста вартість у часі» names its period and the
chosen accounts in the same way, and links only to the tab «Чиста вартість», with its period, accounts, folders, currency and step.
In «Топ категорій» a category's row links to «Операції» as its sum in «Аналітика» does, and a
folder's row to the entries of the categories it sums, in that asset; a row converted into the card's currency keeps the filter's
assets instead. Both screens then show the
same figures or the entries behind them. A preview has no links.

#### Scenario: Narrowed card
- **GIVEN** a card of «Цей місяць» with the account «Mono Black», the category «Кафе» and the tag `trip=lviv`
- **WHEN** a member opens the dashboard
- **THEN** it reads «Цей місяць» with its dates, «Рахунок: Mono Black», «Категорія: Кафе» and that there is 1 more

#### Scenario: From the card to the analytics
- **WHEN** a member follows «Аналітика» on that card
- **THEN** «Аналітика» opens with the same period, account, category and tag, each asset on its own, and the same sums

#### Scenario: Folder narrowed by the filter
- **GIVEN** a card by folders whose filter has only the category «Кафе» of the folder «Їжа»
- **WHEN** a member follows the row «Їжа»
- **THEN** «Операції» lists entries of «Кафе», not of the other categories of «Їжа»

#### Scenario: From a chart to the analytics
- **GIVEN** a «Чиста вартість у часі» card of the folder «Банки» in USD by quarters
- **WHEN** a member follows «Аналітика» on it
- **THEN** the tab «Чиста вартість» opens with the same period, folder, currency and step, and the same line
