## ADDED Requirements

### Requirement: Entries card
«Операції» SHALL list the newest entries that match the card's filter, at most `limit`, in the order of
`GET /api/entries`. Each row has the icon of the entry's kind, the description or the kind, the
accounts involved, the date, and the amounts with the signs of «Операції», and links to the entry.
When more entries match, the card SHALL say so with a link to «Операції» with its filter.

#### Scenario: Latest entries of an account
- **GIVEN** 12 entries on «Mono Black» and newer ones on «Privat», and a card filtered by «Mono Black» with `limit` 5
- **WHEN** a member opens the dashboard
- **THEN** the card lists the 5 newest entries of «Mono Black», newest first, and a link to the others

#### Scenario: From the card to the entries
- **WHEN** a member follows «Операції» on that card
- **THEN** «Операції» opens filtered by «Mono Black» with the same 5 entries on top

#### Scenario: Opening an entry
- **WHEN** a member chooses a row of the card
- **THEN** the page of that entry opens

### Requirement: Unsorted card
«Нерозібране» SHALL show the number of entries in the queue and the balance of `Unsorted` per asset
(`GET /api/unsorted/summary`), a positive one with a plus, and link to that page. With
an empty queue the card SHALL say that everything is sorted.

#### Scenario: Entries wait
- **GIVEN** 7 entries in the queue with a balance of +1 200 UAH and −50 USD
- **WHEN** a member opens the dashboard
- **THEN** the card shows 7 entries, +1 200 ₴ and −50 $, and «Розібрати» opens the queue

#### Scenario: Everything is sorted
- **GIVEN** an empty queue
- **WHEN** a member opens the dashboard
- **THEN** the card says that everything is sorted

### Requirement: Upcoming payments card
«Найближчі виплати» SHALL show, from `GET /api/deposits` and `GET /api/holdings`, for the chosen
deposits and holdings that are not archived:

- **«До запису»**: every `Due` accrual and payment, oldest first. A holding payment shows the net of
  its parts that are still due.
- **«Попереду»**, nearest first, dated after today and at most `days` days ahead in the wallet's zone: the
  next accrual of each deposit without due ones, the next payment of each holding, the end of a
  deposit's term and the redemption of a bond that is held. A redemption is one row, even when it is also
  the next payment.

Each row SHALL have the name of the subject as a link to it, what it is (accrual, coupon, distribution,
dividend, redemption, end of the term), its date and its net amount. A date in «До запису» also says how long
ago it was, or that it is today. The amount of an upcoming accrual and of a payment with `forecast`
SHALL be marked «прогноз», not by colour alone. An amount that is not known SHALL be said to be unknown
and never shown as zero. The end of a deposit's term shows no amount, so that its balance does not look
like income; a deposit that renews says so.

Together the card shows at most `limit` rows, «До запису» first, and the number of the others. The heading
of «До запису» has the number of all its payments. The card SHALL link to «Інструменти».

With nothing due and nothing within the days, the card SHALL say so and name the date of the next
payment after them, when there is one. When there are no deposits and holdings among the chosen, it
SHALL say that instead.

#### Scenario: Due and upcoming
- **GIVEN** it is 19 December 2026; «Депозит Mono» has an unrecorded accrual of 6 December with net 109.87 UAH, «ОВДП 238968» has a coupon of 10 January 2027 with net 2 485.50 UAH, and «Inzhur REIT» a forecast distribution of 20 January 2027 with net 946 UAH
- **WHEN** a member opens a dashboard with a card of 90 days
- **THEN** «До запису» has the accrual of 6 December, «13 днів тому», with 109.87 ₴, and «Попереду» has the coupon with 2 485.50 ₴ and then the distribution with 946 ₴ marked «прогноз»

#### Scenario: More than the limit
- **GIVEN** 4 due payments, 3 upcoming ones and `limit` 5
- **WHEN** a member opens the dashboard
- **THEN** the card shows the 4 due ones, the nearest upcoming one and that there are 2 more

#### Scenario: Partly recorded payment
- **GIVEN** a due coupon with a recorded part of 1 657.00 UAH and a due part of 828.50 UAH
- **WHEN** a member opens the dashboard
- **THEN** its row in «До запису» shows 828.50 ₴

#### Scenario: Coupon and redemption on one day
- **GIVEN** a held bond whose last coupon and redemption are both on 10 February 2027
- **WHEN** a member opens the dashboard on 19 December 2026
- **THEN** «Попереду» has a row for the coupon and a row for the redemption

#### Scenario: Nothing soon
- **GIVEN** a card of 30 days and the only next payment on 10 June 2027, seen on 19 December 2026
- **WHEN** a member opens the dashboard
- **THEN** the card says that there are no payments in the next 30 days and that the next one is on 10 June 2027

#### Scenario: Chosen folder of subjects
- **GIVEN** a card of the folder «ОВДП» with two bonds, and a deposit outside it with a due accrual
- **WHEN** a member opens the dashboard
- **THEN** only payments of the two bonds are shown

### Requirement: Fresh data in cards
Cards SHALL read their data each time «Головна» is opened. When a member writes entries, records, links or
skips a payment, or merges or completes unsorted entries in the app while a dashboard is on the screen, the
cards SHALL read their data again, keeping the former figures until the answer comes. Changes made elsewhere
(by another member or an import) are shown the next time «Головна» is opened.

#### Scenario: New entry from the dashboard
- **GIVEN** a dashboard with an «Операції» card on the screen
- **WHEN** a member adds a spending with «Нова операція»
- **THEN** the card shows it without a reload

#### Scenario: Recorded payment
- **GIVEN** a «Найближчі виплати» card with a due accrual
- **WHEN** a member follows it, records it and returns to «Головна»
- **THEN** the accrual is no longer in «До запису»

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
| `Entries` | `filter`, whose period is optional; `limit`: 3–20 |
| `Unsorted` | none |
| `UpcomingPayments` | `subjects`, `folders`; `days`: `30`, `90`, `180` or `365`; `limit`: 3–20 |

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

### Requirement: Card editor
Adding or setting up a card SHALL open an editor with the card's type, the settings of that type,
an optional title, the width and height, and a live preview that shows the wallet's real data as the
card would. Accounts and folders are chosen in the same tree as in the ledger filter, retired
accounts included; currencies among the wallet's currencies. Without a title the card is named by
its type.

For a card with a filter the editor SHALL offer the filter panel of `wallets-ledger-filter` with
all its dimensions. A new card of sums has the period «Цей місяць», compares with the previous period,
and ranks 5 expense categories. Removing the period or choosing «Скинути» returns to «Цей місяць». A
new «Операції» card has an empty filter and 5 rows; its period can be removed, and «Скинути» empties
the filter.

For «Найближчі виплати» the editor SHALL offer the tree of the wallet's deposits and holdings with
their folders, and those chosen before that are neither any more; a new card covers all of them, 90
days ahead, with 5 rows. «Нерозібране» has no settings besides the title and the size.

Changing the type SHALL keep the title, the size and what the types share: the whole filter
between two types with a filter, otherwise the chosen accounts and folders of accounts, those that
no longer exist included. A filter without a period gets «Цей місяць» when the new type requires one.
Settings the new type does not have SHALL be kept until the editor closes, so that returning to the
former type shows them again. A new card takes the usual size of its type until a member chooses a width or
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

#### Scenario: Through a type without settings
- **GIVEN** the editor of an «Операції» card filtered by the account «Mono Black»
- **WHEN** a member changes the type to «Нерозібране», and then to «Витрати й доходи»
- **THEN** the filter has the account «Mono Black» and the period «Цей місяць»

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
SHALL say so and offer to set it up. A card that reads several sources SHALL show the failure when any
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

### Requirement: Saved ledger filter of a card
A card's `filter` SHALL hold the parameters of the ledger filter (`wallets-ledger-filter`) under
their names and with their rules: `q`, `period`, `from`, `to`, `amountMin` and `amountMax` are
optional; `kind`, `account`, `category`, `asset`, `subject`, `folder` and `tag` are lists that
SHALL be sent, an empty list meaning a dimension that is not set. A missing list SHALL be refused
as required, never read as an empty one. Repeated values are stored once.

The filter of `IncomeExpenses` and `TopCategories` SHALL have a period: `period`, or `from`, or `to`;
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

### Requirement: Filter of a card on the dashboard
A card with a filter SHALL name its period (the name of a preset, or the dates) with the dates it
covers. When the filter sets anything else, the card SHALL say by what it is narrowed: the first
two values as the filter chips name them and the number of the others.

«Операції» names its period without the dates of a preset, and «За весь час» when it has none.

A card SHALL link to «Операції» with its filter, and a card of sums also to «Аналітика» with its
filter and comparison.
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
