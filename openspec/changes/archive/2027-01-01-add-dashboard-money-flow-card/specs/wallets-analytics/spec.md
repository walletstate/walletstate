## ADDED Requirements

### Requirement: Money put into assets
The system SHALL tell what was paid for assets and received for them from the postings on `Conversion`, by entry. An asset of the type `Fiat` is **money**; an asset of any other type is a **holding**. An entry whose `Conversion` postings have a non-zero sum in a holding is a **trade**, and its amounts are:

| Holdings with a non-zero sum | Amounts |
| --- | --- |
| one | its sums of money, all on that holding |
| two, and no money | the sum of the given one (positive on `Conversion`), on the received one, and the same with the opposite sign on the given one |
| otherwise | its sums of money, on «several assets» |

An amount SHALL be positive when it was paid and negative when it was received; it is what the entry says, never a later price. An amount SHALL NOT be split between holdings or counted twice.
An exchange of money for money, a transfer, an opening balance, a holding received as income and a fee are not trades; a fee of a trade stays an expense.

A trade is counted whole when its entry matches the ledger filter. With categories or folders of categories in the filter no trade SHALL be counted, as a trade is not on a category.

#### Scenario: Bond bought with a fee
- **GIVEN** an exchange with Mono White −10 050 UAH, Комісії +50 UAH, Conversion +10 000 UAH and −10 «Bond B», and Mono Savings +10 «Bond B»
- **WHEN** a member reads what was put into assets
- **THEN** «Bond B» has 10 000 UAH, and the 50 UAH are only an expense

#### Scenario: Sale and redemption
- **GIVEN** «Fund A» bought for 2 000 UAH and sold for 7 000 UAH in the period, and «Bond B» redeemed for 10 000 UAH
- **WHEN** a member reads what was put into assets
- **THEN** «Fund A» has −5 000 UAH and «Bond B» −10 000 UAH

#### Scenario: Reinvested payment
- **GIVEN** an income entry of a fund of 110 UAH with 15.40 UAH of taxes, of which 94.50 UAH bought new units of «Fund A»
- **WHEN** a member reads what was put into assets
- **THEN** «Fund A» has 94.50 UAH

#### Scenario: One holding for another
- **GIVEN** 1 BTC exchanged for 20 ETH when 1 BTC was worth 4 000 000 UAH
- **WHEN** a member reads what was put into assets in UAH
- **THEN** ETH has 4 000 000 UAH and BTC −4 000 000 UAH

#### Scenario: Two holdings in one entry
- **GIVEN** an entry with 5 000 UAH paid for units of «Fund A» and «Fund C» together
- **WHEN** a member reads what was put into assets
- **THEN** the 5 000 UAH are on several assets, and neither fund has any of them

#### Scenario: Money for money
- **GIVEN** 4 200 UAH exchanged for 100 USD
- **WHEN** a member reads what was put into assets
- **THEN** nothing is counted

#### Scenario: Filter by a category
- **GIVEN** a bond bought with a fee on Комісії
- **WHEN** a member reads what was put into assets with the category Комісії
- **THEN** nothing is counted

### Requirement: Money put on deposits
The system SHALL tell what was put on each **deposit account** (the account of a subject with deposit terms, retired ones included) as the sum of its postings in assets of the type `Fiat`: positive when more was put on it than taken, negative otherwise. Interest left on the
deposit counts as put on it, as it is income too; interest paid out to another account does not. Deposits in an asset of another type are a holding and count only as **Money put into assets**.

Entries with a posting on `Opening` or `Unsorted` SHALL NOT be counted. An entry is counted whole when it matches the ledger filter, and never with categories or folders of categories in the filter.

#### Scenario: Topped up and partly taken
- **GIVEN** 5 000 UAH moved from Mono Black to the deposit account «Скарбничка» and 1 000 UAH moved back in the period
- **WHEN** a member reads what was put on deposits
- **THEN** «Скарбничка» has 4 000 UAH

#### Scenario: Interest that stays
- **GIVEN** a recorded accrual of 200 UAH with 46 UAH of taxes, capitalized on «Скарбничка»
- **WHEN** a member reads what was put on deposits
- **THEN** «Скарбничка» has 154 UAH

#### Scenario: Interest paid out
- **GIVEN** a recorded accrual of «Строковий» paid out to Mono Black
- **WHEN** a member reads what was put on deposits
- **THEN** «Строковий» has nothing of it

#### Scenario: Deposit returned
- **GIVEN** a deposit of 20 000 UAH opened a year ago and returned to Mono Black in the period
- **WHEN** a member reads what was put on deposits
- **THEN** it has −20 000 UAH

#### Scenario: Opening balance of a deposit
- **GIVEN** the opening balance of 10 000 UAH of a deposit account dated in the period
- **WHEN** a member reads what was put on deposits
- **THEN** nothing is counted

### Requirement: Totals of placed money
`GET /api/analytics/placements` (wallet route) SHALL take the parameters of `GET /api/analytics/categories` with the same rules, and return `{ period, compared, rows }` with the same `period` and `compared`. `rows` holds
`{ kind, placed, deposit, asset, amount, comparedAmount }`, the sums of **Money put into assets** and **Money put on deposits** in the asset they were paid in:

| `kind` | Row of |
| --- | --- |
| `Asset` | one holding: `placed` is its id |
| `SeveralAssets` | several assets |
| `Deposit` | one deposit account: `deposit` is its id |

`placed` and `deposit` are null otherwise. Zero rows, `comparedAmount` and **Sums in one currency** are as in the totals by category; what has no price stays in its own asset. Rows are ordered by kind in this order, `placed` or `deposit`, then asset.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid, 400); `AssetNotFound` (NotFound, 404) for an `in` the wallet cannot see.

#### Scenario: Paid in two currencies
- **GIVEN** «Fund A» bought for 1 000 UAH, and for 100 USD on a day when 1 USD was 42 UAH
- **WHEN** a member reads the totals, and then with `in=<UAH>`
- **THEN** «Fund A» has the rows 1 000 UAH and 100 USD, and then one row of 5 200 UAH

#### Scenario: Cost, not value
- **GIVEN** «Bond B» bought for 10 000 UAH whose market price of the same day makes it worth 10 200 UAH
- **WHEN** a member reads the totals with `in=<UAH>`
- **THEN** «Bond B» has 10 000 UAH

#### Scenario: What is left is the change of money
- **GIVEN** entries only in UAH without unsorted ones and opening balances, with income, expenses, trades and deposits
- **WHEN** a member reads the totals by category and the totals of placed money of the same period
- **THEN** income minus expenses minus the placed money equals the change of the balances in UAH of the accounts that are not deposits

#### Scenario: Placed money of another wallet
- **WHEN** a member of W reads the totals with `account=<an account of wallet X>`
- **THEN** the response is `200` with no rows, and no amount of X is ever included
