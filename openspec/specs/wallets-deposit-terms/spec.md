# wallets-deposit-terms Specification

## Purpose

Deposits in the `wallets` module: deposit terms as an optional extension of a subject (term, renewal, dated rates, day basis, interest period and destination, income category, withheld taxes), the accrual schedule computed from the deposit account's daily balance, recording a due accrual as an income entry once, the deposits overview, Row-Level Security on the deposit tables, and the terms dialog of the web app.

## Requirements

### Requirement: Deposit terms fields and validation
`DepositTerms` ([domain-model.md](../../../../project/architecture/domain-model.md#depositterms))
SHALL be an optional 1:1 extension of a subject of the current wallet. A subject with terms is
a **deposit** (`kind` `Deposit`), and its `link` is its **deposit account**: the account that
holds the deposit's money. The terms SHALL have:
- `subject`, `asset` and `openedOn` (a date);
- `term`: `{ count, unit }` with unit `Day` | `Month`, or null for open-ended savings;
- `autoRenew`;
- `rates`: a list of `{ from, rate }`, ordered by `from`;
- `dayCount`: `Actual365` | `ActualActual`;
- `interestPeriod`: `Monthly` | `Quarterly` | `AtMaturity`;
- `interestTo`: `Capitalize` | `Payout`, with `payoutAccount` (an `AccountId` or null);
- `incomeAccount`: an `AccountId`;
- `taxes`: an ordered list of `{ name, rate, account }`.

The deposit's dates are local dates in the wallet's zone; the terms carry no zone.

Rates and tax rates are percentages sent as JSON strings.

| Field | Rule |
| --- | --- |
| subject `link` | an active non-system `Asset` account of the current wallet, not the deposit account of another subject with terms. Replacing terms keeps working when the account the terms already use was retired since |
| `asset` | an active wallet asset of the current wallet with an active catalogue asset; one of the deposit account's `supportedAssets` when it restricts them. An update may keep the asset it already has even if it was disabled or retired since |
| `term.count` | 1–3660 for `Day`, 1–120 for `Month` |
| `autoRenew` | true only with a `term` |
| `rates` | at most 100; each `from` on or after `openedOn`, no two with the same `from`; `rate` from 0 to 1000 with at most 4 decimal places |
| `interestPeriod` | `AtMaturity` only with a `term` |
| `payoutAccount` | set if and only if `interestTo` is `Payout`; an active non-system `Asset` account of the current wallet other than the deposit account, accepting `asset` |
| `incomeAccount` | an active `Income` account of the current wallet |
| `taxes` | at most 5; `name` 1–64 characters after trimming, unique case-insensitively; `rate` greater than 0 and less than 100 with at most 4 decimal places; `account` an active `Expense` account of the current wallet |

Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (Invalid, 400). An account or asset reference that does not satisfy its rule
SHALL fail with `DepositReferenceInvalid` (Conflict, 409) naming the field. A subject whose link
is not a valid deposit account SHALL fail with `DepositAccountInvalid` (Conflict, 409).

#### Scenario: Invalid fields are reported together
- **WHEN** a member sets terms with `autoRenew` true and no `term`, a rate of 1200 and a tax named «ПДФО» twice
- **THEN** the response is `400` with `ValidationFailed` naming `autoRenew`, `rates[0].rate` and `taxes[1].name`, and nothing is stored

#### Scenario: Payout needs a payout account
- **WHEN** a member sets terms with `interestTo` `Payout` and no `payoutAccount`, or with `Capitalize` and a `payoutAccount`
- **THEN** the response is `400` with `ValidationFailed` naming `payoutAccount`

#### Scenario: References must have the right type
- **WHEN** a member sets terms with an `Expense` account as `incomeAccount`, or a retired account as a tax account
- **THEN** the response is `409` with `DepositReferenceInvalid` naming that field, and nothing is stored

#### Scenario: Subject must be linked to its own asset account
- **WHEN** a member sets terms on a subject without a link, on one linked to a wallet asset or a `Liability` account, or on one linked to the deposit account of another deposit
- **THEN** the response is `409` with `DepositAccountInvalid`, and nothing is stored

### Requirement: Manage deposit terms
Wallet routes SHALL manage a subject's deposit terms:
- `GET /api/subjects/{subjectId}/deposit` returns them (`200`).
- `PUT /api/subjects/{subjectId}/deposit` sets or replaces them from `{ asset, openedOn, term?,
  autoRenew, rates, dayCount, interestPeriod, interestTo, payoutAccount?, incomeAccount, taxes }` (`200` with the terms).
- `DELETE /api/subjects/{subjectId}/deposit` removes them (`204`). The subject becomes `General`
  again and keeps its link; the entries of recorded accruals stay as ordinary entries.

Replacing terms SHALL keep every recorded period on the schedule: when the new terms have no
period ending on the date of an accrual whose entry still exists, the request fails with
`DepositRecordedPeriodsMoved` (Conflict, 409) listing those dates, and nothing changes.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`;
`SubjectNotFound` (NotFound, 404); `DepositTermsNotFound` (NotFound, 404) on `GET` and `DELETE`
when the subject has no terms; `DepositAccountInvalid`; `DepositReferenceInvalid`;
`DepositRecordedPeriodsMoved`.

#### Scenario: Member turns a subject into a deposit
- **GIVEN** W has the `Asset` account «Mono депозит березень» supporting UAH, the subject «Депозит Mono березень» linked to it, the income category «Відсотки» and the expense categories «ПДФО» and «Військовий збір»
- **WHEN** a member sets terms: UAH, opened 6 March 2026, 12 months, auto-renew, rate 14 % from 6 March 2026, `Actual365`, monthly, capitalized, income «Відсотки», taxes ПДФО 18 % and військовий збір 5 %
- **THEN** the response is `200` with those terms, reading them returns the same, and the subject's `kind` is `Deposit`

#### Scenario: Removing terms keeps recorded interest
- **GIVEN** «Депозит Mono березень» has a recorded accrual
- **WHEN** a member removes its terms
- **THEN** the response is `204`; reading the terms is `404` with `DepositTermsNotFound`; the subject is `General` with the same link; and the accrual's entry is still in the register with the subject on its postings

#### Scenario: Changing terms cannot move recorded periods
- **GIVEN** «Депозит Mono березень» has the accrual ending 6 April 2026 recorded
- **WHEN** a member replaces its terms with the opening date 10 March 2026, and then with a new rate only
- **THEN** the first is `409` with `DepositRecordedPeriodsMoved` listing 6 April 2026 and nothing changes, and the second succeeds

#### Scenario: Another wallet's subject is not found
- **WHEN** a member of W reads or sets terms on a subject of wallet X
- **THEN** the response is `404` with `SubjectNotFound`

### Requirement: Accrual schedule
`GET /api/subjects/{subjectId}/deposit/schedule?until={date}` SHALL return the deposit's interest
credits from `openedOn` up to `until`, at most 600 periods. By default `until` is the end of the
current term, or 12 months after today in the wallet's zone for open-ended or renewing deposits.
Each period SHALL have:
- `from` and `to` dates and `termStart`;
- `status`: `Recorded` | `Due` | `Upcoming`;
- `gross`, the `taxes` (one amount per tax, in the terms' order) and `net`;
- the `entry`, when recorded.

The schedule SHALL be computed like this:
- **Terms.**
  - The first term starts on `openedOn` and ends `term` later. A month-based term ends on the same
    day of the month, or on the last day of a shorter month.
  - With `autoRenew` the next term starts where the previous one ends, for the same term. Without
    it there are no periods after maturity.
  - Open-ended deposits have one endless term.
- **Credit dates.** Within each term, credits are counted from the term's start: `Monthly` one
  month apart, `Quarterly` three months apart. The last period of a fixed term ends at maturity.
  `AtMaturity` has one period per term.
- **Interest.**
  - For each day `d` from `from` (inclusive) to `to` (exclusive), take the deposit account's
    balance in `asset` at the end of `d`. Multiply it by the rate effective on `d` divided by 100,
    and divide by the day basis: 365 for `Actual365`; for `ActualActual`, 365 or 366, the length
    of `d`'s year.
  - `gross` is the sum, rounded half-up to the asset's scale (2 when it has none).
  - When no rate covers some day of the period, `gross`, `taxes` and `net` are null.
- **Taxes.** Each tax is `gross` times its rate divided by 100, rounded the same way. `net` is
  `gross` minus the taxes.
- **Balance.** Up to today the balance comes from the ledger; after today it is today's ledger
  balance. With `Capitalize`, the `net` of every earlier unrecorded period is added from the day
  it ends.
- **Recorded periods** show the amounts of their entry instead of the computed ones.
- **Status.** `Due` when `to` is today or earlier in the wallet's zone and the period is not
  recorded; otherwise `Upcoming`.

An `until` before `openedOn` returns no periods.

Authorization: any member of the current wallet. Declared errors: `SubjectNotFound`;
`DepositTermsNotFound`.

#### Scenario: Monthly capitalized deposit
- **GIVEN** «Депозит Mono березень» with the terms above, a balance of 12 000 UAH from 6 March 2026 and nothing recorded
- **WHEN** a member reads its schedule on 10 April 2026
- **THEN** the first period is 6 March – 6 April 2026 and `Due`, with gross 142.68 (12 000 × 14 % × 31 / 365), ПДФО 25.68, військовий збір 7.13 and net 109.87
- **AND** the second period starts on 6 April with interest on 12 109.87 UAH and is `Upcoming`

#### Scenario: Rate change applies from its date
- **GIVEN** the deposit's rates are 14 % from 6 March and 12 % from 20 March 2026
- **WHEN** a member reads its schedule
- **THEN** the first period counts 14 days at 14 % and 17 days at 12 %

#### Scenario: Renewal continues the schedule
- **GIVEN** a 3-month deposit opened 6 March 2026 with `autoRenew` and `AtMaturity`
- **WHEN** a member reads its schedule until 31 December 2026
- **THEN** it has periods ending 6 June, 6 September and 6 December 2026, each with a `termStart` of its own

#### Scenario: Matured deposit without renewal
- **GIVEN** a monthly 3-month deposit opened 6 March 2026 without `autoRenew`
- **WHEN** a member reads its schedule until 31 December 2026
- **THEN** it has three periods ending 6 April, 6 May and 6 June 2026, and none after

#### Scenario: Missing rate
- **GIVEN** an open-ended savings deposit with no rates
- **WHEN** a member reads its schedule
- **THEN** each period has null `gross`, `taxes` and `net`

### Requirement: Record an accrual
`POST /api/subjects/{subjectId}/deposit/accruals` with `{ to, gross?, taxes?, description? }`
SHALL create an entry for the schedule period that ends on `to` and return the period with its
`entry` (`201`).
- **Amounts.** Without `gross` and `taxes` the computed amounts are used. Otherwise the given
  ones: `gross` greater than 0 and each tax at least 0 (`ValidationFailed`); `taxes` one amount
  per tax of the terms, in order, `gross` greater than the sum of the taxes, and no amount finer
  than the asset's scale, otherwise `DepositAccrualAmountsInvalid` (Conflict, 409) naming the
  field. Given `gross` alone, the taxes are computed from it.
- **Entry.** Dated `to` at 12:00 in the wallet's zone, kind `Income`, with the given
  description. Postings:
  - `net` in `asset` to the deposit account (`Capitalize`) or to `payoutAccount` (`Payout`);
  - each non-zero tax to its account, with the subject;
  - `gross` from `incomeAccount`, with the subject.

A period SHALL be recorded at most once while its entry exists. Deleting the entry makes the
period `Due` again; editing it changes the amounts the schedule shows.

Authorization: any member of the current wallet. Declared errors:
- `ValidationFailed`, `SubjectNotFound`, `DepositTermsNotFound`;
- `DepositPeriodNotFound` (NotFound, 404) when no period of the schedule ends on `to`;
- `DepositAccrualNotDue` (Conflict, 409) when `to` is after today in the wallet's zone;
- `DepositAccrualRecorded` (Conflict, 409);
- `DepositRateMissing` (Conflict, 409) when the period has no computed amounts and `gross` is not
  given;
- `DepositAccrualAmountsInvalid` (Conflict, 409);
- the posting errors of entries: `EntryAccountRetired`, `EntryAssetNotEnabled`,
  `EntryAssetNotSupported`, `EntrySubjectRetired`.

#### Scenario: Member records a due accrual
- **GIVEN** the due period 6 March – 6 April 2026 of «Депозит Mono березень» with gross 142.68, ПДФО 25.68, військовий збір 7.13 and net 109.87
- **WHEN** a member records it
- **THEN** the response is `201`, and an `Income` entry dated 6 April 2026 12:00 Kyiv time has the postings «Mono депозит березень» +109.87 UAH, «ПДФО» +25.68 UAH, «Військовий збір» +7.13 UAH and «Відсотки» −142.68 UAH
- **AND** the last three postings carry the subject «Депозит Mono березень», and the period is `Recorded` with that entry

#### Scenario: Interest appears in the subject report
- **GIVEN** the accrual above is recorded
- **WHEN** a member reads the report of «Депозит Mono березень» for 2026
- **THEN** UAH shows income 142.68, expenses 32.81 and result 109.87

#### Scenario: Amounts corrected to match the bank
- **WHEN** a member records the same period with gross 142.70 and taxes 25.69 and 7.14
- **THEN** the entry uses those amounts and the deposit account gets +109.87 UAH

#### Scenario: Payout goes to another account
- **GIVEN** the terms pay interest out to «Mono Black»
- **WHEN** a member records a due period
- **THEN** the net amount goes to «Mono Black» and the deposit account's balance does not change

#### Scenario: A period is recorded once
- **WHEN** a member records a period that is already recorded
- **THEN** the response is `409` with `DepositAccrualRecorded` and no entry is created

#### Scenario: Deleting the entry frees the period
- **GIVEN** a recorded period
- **WHEN** a member deletes its entry and reads the schedule
- **THEN** the period is `Due` again with the computed amounts

#### Scenario: Future period cannot be recorded
- **WHEN** a member records a period that ends tomorrow
- **THEN** the response is `409` with `DepositAccrualNotDue`

### Requirement: Deposits overview
`GET /api/deposits` SHALL list every subject of the current wallet that has deposit terms, active
and retired. Each item has:
- its `subject` and `terms`;
- `currentRate`: the rate effective today, or null;
- `termStart`: the start of the current term;
- `nextMaturity`: the end of the current term, or null for open-ended deposits and after maturity
  without renewal; on a maturity day it is that day, renewing or not;
- `matured`: true after maturity without renewal;
- `nextAccrual`: the first unrecorded period's `to` and `net`, or null;
- `due`: the `Due` periods, in the schedule's shape, so that the overview alone can list them.

Authorization: any member of the current wallet. Declared errors: none.

#### Scenario: Overview lists the wallet's deposits
- **GIVEN** W has two deposits and wallet X has one
- **WHEN** a member of W lists deposits
- **THEN** the response holds W's two deposits with their next maturity and due accruals, and nothing from X

#### Scenario: Renewing deposit shows its next maturity
- **GIVEN** a 12-month auto-renewing deposit opened 6 March 2025
- **WHEN** a member lists deposits on 10 April 2026
- **THEN** its `termStart` is 6 March 2026 and `nextMaturity` 6 March 2027

### Requirement: Deposit isolation in the database
The deposit tables SHALL have Row-Level Security confining every row to the transaction's wallet,
and their references to subjects, accounts and entries SHALL stay within the same wallet.

#### Scenario: Other wallets' terms are invisible
- **WHEN** a transaction for wallet W reads the deposit tables
- **THEN** it sees no row of wallet X

#### Scenario: Cross-wallet reference is refused
- **WHEN** a transaction in W inserts terms whose income account belongs to X
- **THEN** the database refuses it

### Requirement: Deposit terms dialog
The web app SHALL implement the approved mockups (`design/deposits/`). The «Умови депозиту»
dialog SHALL open from «Умови депозиту…» in a subject's menu on «Об'єкти» and on the subject
page. Its fields:
- the deposit account: the subject's link, or a pick among the active `Asset` accounts when the
  subject has none, saved as the subject's link first;
- the asset: from the account's supported assets, or any active wallet asset;
- the opening date, and the term (count and days or months, or «Без строку»);
- «Пролонгується автоматично»;
- the rate history: rows of «Діє з» and «Ставка, %», added and removed;
- the day basis and the interest period;
- «Капіталізувати» or «Виплачувати на рахунок» with the account;
- the income category;
- the taxes: rows of name, rate and category, added and removed.

New terms take their taxes, income category and day basis from the most recently changed deposit
of the wallet that is still active. For a deposit the dialog loads its current terms before it can
be saved. The dialog can also remove the terms after a confirmation. Server errors are shown on
their fields.

#### Scenario: Member sets up a deposit
- **WHEN** a member opens «Умови депозиту…» on «Депозит Mono березень», fills in 12 months, 14 %, monthly, capitalized, «Відсотки» and the taxes, and saves
- **THEN** a toast confirms it, and the subject's row on «Об'єкти» shows «14 %» and the maturity date

#### Scenario: Taxes prefilled from another deposit
- **GIVEN** W already has a deposit with taxes ПДФО 18 % and військовий збір 5 %
- **WHEN** a member opens «Умови депозиту…» on a subject without terms
- **THEN** the dialog has those taxes and that income category filled in
