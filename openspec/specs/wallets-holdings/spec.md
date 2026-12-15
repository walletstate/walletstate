# wallets-holdings Specification

## Purpose

Holdings of income-paying securities in the `wallets` module: a subject linked to a held security with the wallet's payout account, income category and withheld taxes, the payment schedule computed from the units held and the security's payments (bond coupons and redemption today, fund distributions and dividends later), recording a payment as an entry once, the holdings overview, Row-Level Security on the holding tables, and the payout settings dialog of the web app.

## Requirements

### Requirement: Holding settings of a subject
`HoldingSettings` ([domain-model.md](../../../../project/architecture/domain-model.md#holdingsettings))
SHALL be an optional 1:1 extension of a subject of the current wallet. A subject with settings is
a **holding**, and its `link` is a wallet asset of a type that has payments: `Bond`
(`wallets-bond-terms`), `Fund` or `Stock` (`wallets-distributions`). Its `kind` follows the
asset's type (`Bond`, `Fund` or `Stock`). The settings are the
wallet's own and SHALL have:
- `subject` and `asset` (the subject's link);
- `payouts`: the **payout rules**, a list of `{ account, payoutAccount }` — the payments for the
  units held on `account` are paid to `payoutAccount` (see «Payout of a holding account»);
- `incomeAccount`: the income category of taxable payments (coupons, distributions, dividends);
- `taxes`: an ordered list of `{ name, rate, account }`, withheld from each taxable payment.

Payment dates are local dates in the wallet's zone; the settings carry no zone.

| Field | Rule |
| --- | --- |
| subject `link` | an active wallet asset of the current wallet whose catalogue asset has a type with payments, not the link of another holding. Replacing settings keeps working when that wallet asset was disabled since |
| `payouts` | at most 50; no two with the same `account` |
| `payouts[].account` | an active non-system `Asset` account of the current wallet. Replacing settings may keep a rule whose account was retired since |
| `payouts[].payoutAccount` | an active non-system `Asset` account of the current wallet; when the security's payments are known, one that accepts the asset they are paid in |
| `incomeAccount` | an active `Income` account of the current wallet |
| `taxes` | at most 5; `name` 1–64 characters after trimming, unique case-insensitively; `rate` greater than 0 and less than 100 with at most 4 decimal places; `account` an active `Expense` account of the current wallet |

Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (Invalid, 400). An account reference that does not satisfy its rule SHALL fail
with `HoldingReferenceInvalid` (Conflict, 409) naming the field. A subject whose link is not a
valid holding SHALL fail with `HoldingSubjectInvalid` (Conflict, 409).

#### Scenario: Subject must be linked to a security with payments
- **WHEN** a member sets holding settings on a subject without a link, on one linked to an account, on one linked to the wallet asset UAH, or on one linked to a bond another holding already uses
- **THEN** the response is `409` with `HoldingSubjectInvalid`, and nothing is stored

#### Scenario: Payout account must accept the payment asset
- **GIVEN** the terms of `UA4000238968` pay in UAH
- **WHEN** a member sets settings with a payout rule whose payout account supports only USD
- **THEN** the response is `409` with `HoldingReferenceInvalid` naming `payouts[0].payoutAccount`

#### Scenario: Invalid taxes are reported together
- **WHEN** a member sets settings with a tax rate of 100 and a tax named «ПДФО» twice
- **THEN** the response is `400` with `ValidationFailed` naming `taxes[0].rate` and `taxes[1].name`

#### Scenario: One rule per holding account
- **WHEN** a member sets settings with two payout rules for «Mono ОВДП»
- **THEN** the response is `400` with `ValidationFailed` naming `payouts[1].account`

#### Scenario: Member turns a subject into a fund holding
- **GIVEN** W has enabled the fund «Inzhur REIT», the subject «Inzhur REIT» linked to it and the income category «Дивіденди й виплати фондів»
- **WHEN** a member sets its settings: no payout rules, that income category, ПДФО 9 % and військовий збір 5 %
- **THEN** the response is `200`, and the subject's `kind` is `Fund`

### Requirement: Manage holding settings
Wallet routes SHALL manage a subject's holding settings:
- `GET /api/subjects/{subjectId}/holding` returns them (`200`).
- `PUT /api/subjects/{subjectId}/holding` sets or replaces them from `{ payouts,
  incomeAccount, taxes }` (`200` with the settings).
- `DELETE /api/subjects/{subjectId}/holding` removes them with their payout rules (`204`). The
  subject becomes `General` again and keeps its link; the entries of recorded and linked payments
  stay as ordinary entries.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`;
`SubjectNotFound` (NotFound, 404); `HoldingSettingsNotFound` (NotFound, 404) on `GET` and `DELETE`
when the subject has none; `HoldingSubjectInvalid`; `HoldingReferenceInvalid`.

#### Scenario: Member turns a subject into a bond holding
- **GIVEN** W has enabled `UA4000238968`, the subject «ОВДП 238968» linked to it, the accounts «Mono ОВДП» (supporting only the bond) and «Mono Black» (UAH), and the income category «Купони»
- **WHEN** a member sets its settings: «Mono ОВДП» paid to «Mono Black», income «Купони», no taxes
- **THEN** the response is `200` with those settings, and the subject's `kind` is `Bond`

#### Scenario: Removing settings keeps recorded payments
- **GIVEN** «ОВДП 238968» has a recorded coupon
- **WHEN** a member removes its settings
- **THEN** the response is `204`; the subject is `General` with the same link; and the coupon's entry is still in the register with the subject on its postings

#### Scenario: Another wallet's subject is not found
- **WHEN** a member of W reads or sets holding settings on a subject of wallet X
- **THEN** the response is `404` with `SubjectNotFound`

### Requirement: Payment schedule
`GET /api/subjects/{subjectId}/holding/schedule` SHALL return the holding's `units` held today and
its `payments`: the security's payments (for a bond see `wallets-bond-terms`, for a fund or a stock
`wallets-distributions`) plus every payment with a closed part (see «Payment parts»), ordered by
date. Each payment SHALL have:
- `date`, `recordDate` (or null) and `type` (`Coupon` | `Redemption` | `Distribution` | `Dividend`);
- `asset` (what it is paid in) and `perUnit`;
- `parts`, one per holding account, in the shape of «Payment parts»;
- `units`, `gross`, `taxes` (one amount per tax of the settings, in order; none for an untaxed
  payment) and `net`: the sums over its parts that are not `Skipped`;
- `status`: `Closed` when every part is closed, otherwise `Due` or `Upcoming` like its open parts;
  and `forecast` (true for a forecast payment).

The schedule SHALL be computed like this:
- **Day of the units.** The end of `recordDate`, or of the day before `date` without one, in the
  wallet's zone; today when that day is after today.
- **Units.** Today's `units` and each part's units are balances of the held asset on the wallet's
  non-system `Asset` accounts at the end of that day.
- **Amounts.** Each part's `gross` is its `units × perUnit` (a rate that may be finer than the
  currency), rounded half-up to the payment asset's scale (2 when it has none). Each tax of a
  taxable payment is the part's `gross` times its rate divided by 100, rounded the same way; `net`
  is `gross` minus the taxes.
- **Closed parts** show the units and amounts of their record and entry instead of the computed
  ones, also when the security no longer has that payment or the account no longer held units.
- **Status** of an open part: `Due` when `date` is today or earlier in the wallet's zone, otherwise
  `Upcoming`. Forecast payments are always dated after today, so they are `Upcoming`.
- Payments dated today or earlier with zero units on every account and no closed part are left
  out. A security without known payments gives only the payments with closed parts.

Authorization: any member of the current wallet. Declared errors: `SubjectNotFound`;
`HoldingSettingsNotFound`.

#### Scenario: Coupon of a held bond
- **GIVEN** «ОВДП 238968» with the settings above, its asset's coupons of 82.85 UAH on 10 June and 9 December 2026, 30 units on «Mono ОВДП» since 5 May 2026 and nothing recorded
- **WHEN** a member reads its schedule on 12 June 2026
- **THEN** the coupon of 10 June 2026 is `Due` with one part for «Mono ОВДП» paid to «Mono Black», 30 units, gross 2 485.50 UAH and net 2 485.50 UAH, and the coupon of 9 December 2026 is `Upcoming` with 30 units

#### Scenario: Units across accounts
- **GIVEN** the wallet holds 20 units on «Mono ОВДП» and 10 on «ICU Broker»
- **WHEN** a member reads the schedule
- **THEN** every payment counts 30 units, in a part of 20 for «Mono ОВДП» and a part of 10 for «ICU Broker»

#### Scenario: Taxed coupon
- **GIVEN** a holding whose settings withhold ПДФО 18 % and військовий збір 5 %, and a due coupon with gross 1 000.00 on one account
- **WHEN** a member reads its schedule
- **THEN** the coupon has taxes 180.00 and 50.00 and net 770.00

#### Scenario: Rate finer than the currency
- **GIVEN** «Inzhur REIT» with a distribution of 0.0835 UAH per unit, a holding of 100 000 certificates on one account whose settings withhold ПДФО 9 % and військовий збір 5 %
- **WHEN** a member reads its schedule
- **THEN** the distribution has gross 8 350.00 UAH, taxes 751.50 and 417.50, and net 7 181.00

#### Scenario: Each part is rounded on its own
- **GIVEN** a distribution of 0.0835 UAH per unit and 1 001 certificates on «Inzhur», 2 001 on «ICU Broker» and 3 001 on «Mono Інвестиції», without taxes
- **WHEN** a member reads its schedule
- **THEN** the parts have gross 83.58, 167.08 and 250.58 UAH, and the payment's gross is their sum 501.24 UAH

#### Scenario: Payments before the purchase are hidden
- **GIVEN** the wallet bought the bond on 5 May 2026 and the asset has a coupon on 10 December 2025
- **WHEN** a member reads the schedule
- **THEN** the coupon of 10 December 2025 is not listed

#### Scenario: Recorded coupon survives changed terms
- **GIVEN** the coupon of 10 June 2026 is recorded, and the administrator then moves it to 11 June 2026
- **WHEN** a member reads the schedule
- **THEN** it lists the coupon of 10 June 2026 `Closed` with its recorded part and entry, and an unrecorded coupon of 11 June 2026

#### Scenario: Units on the record date
- **GIVEN** a fund distribution with record date 31 May 2026 and pay date 20 June 2026, and the wallet held 100 certificates until it sold 40 on 5 June 2026
- **WHEN** a member reads the schedule on 21 June 2026
- **THEN** the distribution counts 100 units

#### Scenario: Partly closed payment
- **GIVEN** a due coupon with parts for «Mono ОВДП» and «ICU Broker», of which the first is recorded
- **WHEN** a member reads the schedule
- **THEN** the coupon is `Due`, its «Mono ОВДП» part is `Recorded` with its entry and its «ICU Broker» part is `Due`

#### Scenario: Forecast after the last announced payment
- **GIVEN** a monthly fund whose last announced distribution is 1.10 UAH per unit paid on 20 June 2026
- **WHEN** a member reads the schedule on 21 June 2026
- **THEN** it lists `Upcoming` forecast distributions of 1.10 UAH per unit on 20 July, 20 August and every month up to 20 June 2027, each with `forecast` true

### Requirement: Record a holding payment
`POST /api/subjects/{subjectId}/holding/payments` with `{ date, type, account, gross?, taxes?,
reinvest?, description? }` SHALL create an entry for the part of `account` of the payment of the
schedule with that date and type, and return the part with its `entry` (`201`).
- **Amounts.** Without `gross` and `taxes` the part's computed amounts are used. Otherwise the given
  ones: `gross` greater than 0 and each tax at least 0 (`ValidationFailed`); for a taxable payment
  `taxes` one amount per tax of the settings, in order, and `gross` greater than their sum; for an
  untaxed one no `taxes`; no amount finer than the payment asset's scale. Otherwise
  `HoldingPaymentAmountsInvalid` (Conflict, 409) naming the field. Given `gross` alone, the taxes
  are computed from it.
- **Taxable payment entry.** Dated `date` at 12:00 in the wallet's zone, kind
  `Income`, with the given description. Postings:
  - `net` in the payment asset to the part's payout account;
  - each non-zero tax to its account, with the subject;
  - `gross` from `incomeAccount`, with the subject.
- **Reinvestment.** `reinvest` `{ units, cost?, account }` is allowed for a `Distribution` or a
  `Dividend` only. `units` and `cost` are greater than 0 (`ValidationFailed`); `cost` defaults to
  the net and may not exceed it; `account` is an active non-system `Asset` account accepting the
  held asset; `units` within the held asset's scale. Otherwise `HoldingReinvestInvalid` (Conflict,
  409) naming the field. The same entry then also has:
  - the part's payout account − `cost` in the payment asset, with the subject;
  - `Conversion` + `cost` in the payment asset, and `Conversion` − `units` of the held asset;
  - `account` + `units` of the held asset, with the subject.

  The part's `net` stays the income minus the taxes; the part shows `reinvested`.
- Other payment types SHALL be recorded as their security's spec says (the bond redemption in
  `wallets-bond-terms`).

The record SHALL keep the units it was made for and the payout account. Deleting the entry makes
the part `Due` again; editing it changes the amounts the schedule shows.

Authorization: any member of the current wallet. Declared errors:
- `ValidationFailed`, `SubjectNotFound`, `HoldingSettingsNotFound`;
- `HoldingPaymentNotFound` (NotFound, 404) when the security has no announced payment of that date
  and type (forecast payments cannot be recorded);
- `HoldingPaymentNotDue` (Conflict, 409) when `date` is after today in the wallet's zone;
- `HoldingPartClosed` (Conflict, 409) when the part is already recorded, linked or skipped;
- `HoldingNotHeld` (Conflict, 409) when `account` held no units on the day of the units;
- `HoldingPayoutMissing` (Conflict, 409) when the part has no payout account;
- `HoldingPaymentAmountsInvalid` (Conflict, 409);
- `HoldingReinvestInvalid` (Conflict, 409);
- the posting errors of entries: `EntryAccountRetired`, `EntryAssetNotEnabled`,
  `EntryAssetNotSupported`, `EntrySubjectRetired`.

#### Scenario: Member records a due coupon
- **GIVEN** the due coupon of 10 June 2026 of «ОВДП 238968» with a part of 30 units on «Mono ОВДП» paid to «Mono Black» and gross 2 485.50 UAH
- **WHEN** a member records the part of «Mono ОВДП»
- **THEN** the response is `201`, and an `Income` entry dated 10 June 2026 12:00 Kyiv time has the postings «Mono Black» +2 485.50 UAH and «Купони» −2 485.50 UAH with the subject «ОВДП 238968»
- **AND** the part and the coupon are `Recorded` and `Closed`, and the subject report for 2026 shows income 2 485.50 UAH

#### Scenario: Parts are recorded to their own payout accounts
- **GIVEN** a due coupon with 20 units on «Mono ОВДП» paid to «Mono Black» and 10 units on «Inzhur» paid to «Inzhur»
- **WHEN** a member records both parts
- **THEN** there are two entries: 1 657.00 UAH to «Mono Black» and 828.50 UAH to «Inzhur», each with the gross from «Купони»

#### Scenario: Amounts corrected to match the broker
- **WHEN** a member records a part with gross 2 485.49
- **THEN** the entry uses that amount and the schedule shows it

#### Scenario: A payment is recorded once
- **WHEN** a member records a part that is already recorded, linked or skipped
- **THEN** the response is `409` with `HoldingPartClosed` and no entry is created

#### Scenario: Deleting the entry frees the payment
- **GIVEN** a recorded part
- **WHEN** a member deletes its entry and reads the schedule
- **THEN** the part is `Due` again with the computed amounts

#### Scenario: Part without a payout account
- **GIVEN** a due coupon with a part on «ICU Broker», which supports only the bond and has no payout rule
- **WHEN** a member records that part
- **THEN** the response is `409` with `HoldingPayoutMissing`

#### Scenario: Future payment cannot be recorded
- **WHEN** a member records a part of a coupon dated tomorrow
- **THEN** the response is `409` with `HoldingPaymentNotDue`

#### Scenario: Nothing held
- **WHEN** a member records a due coupon for an account that held none of the bond the day before
- **THEN** the response is `409` with `HoldingNotHeld`

#### Scenario: Member records a distribution and reinvests it
- **GIVEN** the due distribution of 20 June 2026 of «Inzhur REIT» with a part of 100 units on «Inzhur» paid to «Inzhur» at 1.10 UAH, taxes ПДФО 9 % and військовий збір 5 %
- **WHEN** a member records it reinvesting 9 units for 94.50 UAH into «Inzhur»
- **THEN** one `Income` entry has «Inzhur» +94.60 UAH and −94.50 UAH, «ПДФО» +9.90 UAH, «Військовий збір» +5.50 UAH, «Дивіденди й виплати фондів» −110.00 UAH, `Conversion` +94.50 UAH and −9 «Inzhur REIT», and «Inzhur» +9 «Inzhur REIT»
- **AND** the part is `Recorded` with net 94.60 UAH and `reinvested` 9

#### Scenario: Reinvestment only for distributions and dividends
- **WHEN** a member records a bond coupon part with `reinvest`
- **THEN** the response is `409` with `HoldingReinvestInvalid` naming `reinvest`

### Requirement: Holdings overview
`GET /api/holdings` SHALL list every holding of the current wallet, active and retired. Each item
has:
- its `subject`, `kind` and `settings`;
- `units` held today;
- `bond`: for a bond, the asset's `faceValue`, `faceAsset` and `maturesOn`, or null without terms;
- `distributions`: for a fund or a stock, the asset's `frequency` and its last announced payment's
  `date`, `perUnit` and `asset`, or null without announced payments;
- `nextPayment`: the first `Upcoming` payment's `date`, `type`, `net` and `forecast`, or null;
- `due`: the `Due` payments with their parts, in the schedule's shape, so that the overview alone
  can list them.

Authorization: any member of the current wallet. Declared errors: none.

#### Scenario: Overview lists the wallet's holdings
- **GIVEN** W has two bond holdings and wallet X has one
- **WHEN** a member of W lists holdings on 12 June 2026
- **THEN** the response holds W's two holdings with their units, next payment and due coupons, and nothing from X

#### Scenario: Bond without terms
- **GIVEN** a bond holding whose asset has no terms yet
- **WHEN** a member lists holdings
- **THEN** its item has `bond` and `nextPayment` null and no `due` payments

#### Scenario: Fund holding shows its forecast
- **GIVEN** a monthly fund holding whose next distribution is not announced yet
- **WHEN** a member lists holdings
- **THEN** its `nextPayment` is the next forecast distribution with `forecast` true

#### Scenario: Partly closed payment stays due
- **GIVEN** a due coupon with one part recorded and one part `Due`
- **WHEN** a member lists holdings
- **THEN** the coupon is in `due` with both parts

### Requirement: Holding isolation in the database
The holding settings, payout rules, taxes and payment records SHALL have Row-Level Security
confining every row to the transaction's wallet, with their references to subjects, accounts and
entries kept within the same wallet.

#### Scenario: Other wallets' holdings are invisible
- **WHEN** a transaction for wallet W reads the holding settings, payout rules, taxes and payment records
- **THEN** it sees no row of wallet X

#### Scenario: Cross-wallet reference is refused
- **WHEN** a transaction in W inserts settings whose income account, or a payout rule whose payout account, belongs to X
- **THEN** the database refuses it

### Requirement: Payout settings dialog
The «Налаштування виплат» dialog (`design/holding-payments/`) SHALL open from «Налаштування
виплат…» in the menu of a subject linked to a wallet asset with payments, on «Об'єкти» and on the
subject page. Its fields: the payout rules, the income category, and the taxes as rows of name,
rate and category, added and removed.
- The payout rules list a row per account that holds the security today and per account that has a
  rule, each with «Рахунок виплати»: «той самий рахунок» when the account accepts the payment
  asset, or an active `Asset` account accepting it; a row whose account does not accept the
  payment asset and has no payout account is marked «потрібен рахунок виплати». «Додати рахунок»
  adds a row for another account. Only rows with a payout account other than the default are sent.
- New settings take their income category and taxes, and the payout rules of the same holding
  accounts, from the most recently changed holding of the same kind that is still active.
- For a holding the dialog loads its current settings before it can be saved; it can also remove
  them after a confirmation. Server errors are shown on their fields.

#### Scenario: Member sets up a bond holding
- **GIVEN** «ОВДП 238968» holds 30 units on «Mono ОВДП», which supports only the bond
- **WHEN** a member opens «Налаштування виплат…» on it, sees «Mono ОВДП» marked «потрібен рахунок виплати», picks «Mono Black» for it and «Купони», and saves
- **THEN** a toast confirms it, and the subject's row on «Об'єкти» shows its units and next payment date

#### Scenario: Settings prefilled from another bond
- **GIVEN** W already has a bond holding with «Mono ОВДП» paid to «Mono Black» and income «Купони»
- **WHEN** a member opens «Налаштування виплат…» on another subject linked to a bond held on «Mono ОВДП»
- **THEN** the dialog has «Mono Black» for «Mono ОВДП» and «Купони» filled in

### Requirement: Payout of a holding account
The payout account of a holding account SHALL be its payout rule's `payoutAccount`. Without a rule
it SHALL be the account itself when it is an active non-system `Asset` account accepting the
payment asset (any asset while the payment asset is unknown). Otherwise the account has no payout
account, and its parts have `payoutAccount` null.

#### Scenario: Account paid to itself
- **GIVEN** «Inzhur» supports UAH and «Inzhur REIT» and has no rule
- **WHEN** a member reads the schedule of «Inzhur REIT»
- **THEN** the part of «Inzhur» has the payout account «Inzhur»

#### Scenario: Rule wins over the default
- **GIVEN** «Mono Інвестиції» supports UAH and has a rule paying to «Mono Black»
- **WHEN** a member reads the schedule
- **THEN** the part of «Mono Інвестиції» has the payout account «Mono Black»

#### Scenario: Account that cannot receive the payment
- **GIVEN** «ICU Broker» supports only the bond and has no rule
- **WHEN** a member reads the schedule
- **THEN** the part of «ICU Broker» has `payoutAccount` null

### Requirement: Payment parts
Every payment of the schedule SHALL be split into **parts** keyed by `(subject, date, type,
account)`: one per non-system `Asset` account holding units on the day of the units, plus one per
account with a closed part. A part has `account`, `units`, `gross`, `taxes`, `net`,
`payoutAccount` (or null), `status` (`Recorded`, `Linked` or `Skipped` — **closed** — or `Due` or
`Upcoming`), the `entry` when recorded or linked, and the units `reinvested` (or null).

A part is closed at most once, and reopening it makes it `Due` again. One entry closes at most one part.

#### Scenario: Three accounts, three parts
- **GIVEN** an ОВДП series held on «Mono ОВДП», «ICU Broker» and «Inzhur» on the day before its coupon
- **WHEN** a member reads the schedule
- **THEN** the coupon has three parts, one per account, each with its own units, amounts and payout account

#### Scenario: One entry closes one part
- **GIVEN** an entry that recorded the part of «Mono ОВДП»
- **WHEN** a member links that entry to the part of «ICU Broker»
- **THEN** the response is `409` with `HoldingEntryLinked`

### Requirement: Link a payment part
`POST /api/subjects/{subjectId}/holding/payments/link` with `{ date, type, account, entry, version,
gross?, taxes?, description? }` SHALL close a due part with an existing entry at `version` that is
a **link candidate** and return the part with its `entry` (`200`). A candidate has one posting on
the part's payout account in the payment asset with a positive amount (the **inflow**), every
other posting in that asset on an `Income`, `Expense` or the system `Unsorted` account, and closes
no part.

#### Scenario: Member links an imported coupon
- **GIVEN** the due coupon part of «Mono ОВДП» paid to «Mono Black» with net 1 657.00 UAH, and an imported entry «Mono Black» +1 657.00 UAH, «Нерозібрані» −1 657.00 UAH on 10 June 2026
- **WHEN** a member links that entry to the part
- **THEN** the response is `200`; the entry is at a new version, kind `Income`, with «Mono Black» +1 657.00 UAH as it was and «Купони» −1 657.00 UAH with the subject; and the part is `Linked` to it

#### Scenario: Entry that is not a candidate
- **WHEN** a member links an entry that moves money between «Mono White» and «Mono Black»
- **THEN** the response is `409` with `HoldingLinkEntryInvalid`, and the entry is unchanged

### Requirement: Linked entry contents
Linking SHALL write a new version of the entry, keeping its datetime, tags and inflow posting and
its description unless `description` is given, with the other postings replaced by the payment's:
for a taxable payment kind `Income`, each non-zero tax to its account and `gross` from
`incomeAccount`, both with the subject; for a redemption as `wallets-bond-terms` says. The part's
`net` is the inflow amount.

#### Scenario: Taxed distribution linked
- **GIVEN** a due distribution part paid to «Mono Black» with taxes ПДФО 9 % and військовий збір 5 %, and an imported «Mono Black» +94.60 UAH against «Інші доходи»
- **WHEN** a member links it with gross 110.00 and taxes 9.90 and 5.50
- **THEN** the new version has «Mono Black» +94.60 UAH, «ПДФО» +9.90 UAH and «Військовий збір» +5.50 UAH with the subject, and «Дивіденди й виплати фондів» −110.00 UAH with the subject

### Requirement: Linked amounts
Without `gross` and `taxes` a taxable link SHALL keep the taxes computed for the part and set
`gross` to the inflow plus those taxes. Given `gross` alone, the taxes are computed from it. The
given or derived amounts follow the amount rules of recording, and `gross` minus the taxes SHALL
equal the inflow; otherwise `HoldingPaymentAmountsInvalid` naming the field. An untaxed payment
takes no `taxes` and its `gross` is the inflow.

#### Scenario: Bank paid a different amount
- **GIVEN** a due coupon part with computed gross 1 000.00, ПДФО 18 % 180.00 and net 820.00, and an inflow of 819.50 UAH
- **WHEN** a member links the entry without amounts
- **THEN** the linked entry has taxes 180.00 and gross 999.50

#### Scenario: Amounts must add up to the inflow
- **WHEN** a member links an inflow of 819.50 UAH with gross 1 000.00 and taxes 180.00
- **THEN** the response is `409` with `HoldingPaymentAmountsInvalid` naming `gross`

### Requirement: Link errors
Linking SHALL be allowed to any member of the current wallet. Besides the errors of recording
(without `HoldingReinvestInvalid`) it SHALL declare `EntryNotFound` (NotFound, 404),
`EntryVersionConflict` (Conflict, 409), `HoldingEntryLinked` (Conflict, 409) when the entry closes
another part and `HoldingLinkEntryInvalid` (Conflict, 409) when it is not a candidate.

#### Scenario: Stale entry version
- **GIVEN** an imported entry at version 2
- **WHEN** a member links it with version 1
- **THEN** the response is `409` with `EntryVersionConflict`, and nothing changes

#### Scenario: Another wallet's entry
- **WHEN** a member of W links an entry of wallet X
- **THEN** the response is `404` with `EntryNotFound`

### Requirement: Link candidates
`GET /api/subjects/{subjectId}/holding/payments/candidates?date&type&account&q?` SHALL return up to
20 link candidates of the part, each with the entry's `id`, `version`, `datetime`, `description`,
`inflow` and the accounts of its other postings: dated from 5 days before to 15 days after the pay
date in the wallet's zone (from the pay date for a redemption), closest inflow to the part's computed net first, then closest date.
Declared errors: `ValidationFailed`, `SubjectNotFound`, `HoldingSettingsNotFound`,
`HoldingPaymentNotFound`, `HoldingPayoutMissing`.

#### Scenario: Closest inflow first
- **GIVEN** a part with net 1 657.00 UAH paid to «Mono Black» on 10 June 2026, and inflows to «Mono Black» of 1 657.00 UAH on 11 June, 1 650.00 UAH on 10 June and 1 657.00 UAH on 1 May 2026
- **WHEN** a member reads the candidates
- **THEN** they are the inflow of 11 June, then that of 10 June; the inflow of 1 May is not listed

#### Scenario: Linked entries are not offered
- **GIVEN** an inflow already linked to another part
- **WHEN** a member reads the candidates, also searching for its description
- **THEN** it is not listed

### Requirement: Link candidates search
With `q` the candidates SHALL not be limited by date and SHALL be the entries whose description
contains `q` (case-insensitive) or whose inflow equals `q` (spaces ignored, a decimal comma or point), newest first.

#### Scenario: Free search
- **WHEN** a member reads the candidates with `q` «купон»
- **THEN** the inflows to the payout account whose description contains «Купон» are listed, newest first, whatever their date

### Requirement: Skip a payment part
`POST /api/subjects/{subjectId}/holding/payments/skip` with `{ date, type, account }` SHALL close a
due part without an entry, keeping its units (`200` with the part, `Skipped`). Declared errors:
`ValidationFailed`, `SubjectNotFound`, `HoldingSettingsNotFound`, `HoldingPaymentNotFound`,
`HoldingPaymentNotDue`, `HoldingPartClosed`, `HoldingNotHeld`.

#### Scenario: Member skips a part
- **GIVEN** a due coupon part of «ICU Broker» that was paid outside the wallet
- **WHEN** a member skips it
- **THEN** the part is `Skipped`, no entry is created, and the coupon's totals leave it out

### Requirement: Reopen a payment part
`POST /api/subjects/{subjectId}/holding/payments/reopen` with `{ date, type, account }` SHALL make
a `Skipped` or `Linked` part `Due` again (`200` with the part); a linked part's entry gets a new
version with the contents of the version before linking. A recorded part is reopened by deleting
its entry. Declared errors: `ValidationFailed`, `SubjectNotFound`, `HoldingSettingsNotFound`,
`HoldingPartNotReopenable` (Conflict, 409) and the posting errors of entries.

#### Scenario: Member un-skips a part
- **GIVEN** a skipped part
- **WHEN** a member reopens it
- **THEN** it is `Due` with the computed amounts

#### Scenario: Unlinking restores the imported entry
- **GIVEN** a part linked to an entry that was «Mono Black» +1 657.00 UAH against «Нерозібрані» before linking
- **WHEN** a member reopens the part
- **THEN** the part is `Due`, and the entry is at a new version with «Mono Black» +1 657.00 UAH and «Нерозібрані» −1 657.00 UAH and its former kind

#### Scenario: Recorded part is not reopened here
- **WHEN** a member reopens a recorded part
- **THEN** the response is `409` with `HoldingPartNotReopenable`

### Requirement: Payment parts in the UI
The web app SHALL implement the approved mockups (`design/holding-payments/`). On the subject page
of a holding and in «До запису» a payment with more than one part SHALL expand into its parts:
account, units, net, payout account and status. A due part offers «Записати», «Прив'язати» and
«Пропустити»; a part without a payout account offers «Налаштувати виплату» instead of the first
two. A recorded or linked part links to its entry; a skipped or linked part offers «Повернути».

#### Scenario: Member records one part
- **GIVEN** a due coupon with parts for «Mono ОВДП» and «Inzhur»
- **WHEN** a member expands it on the subject page and presses «Записати» on «Inzhur»
- **THEN** the record dialog shows the units and amounts of that part and its payout account, and after confirming the part shows «записано ›» while the other stays due

#### Scenario: Member skips and returns a part
- **WHEN** a member presses «Пропустити» on a due part, then «Повернути» on it
- **THEN** the part shows «пропущено», then is due again

### Requirement: Link dialog
«Прив'язати» SHALL open the «Прив'язати операцію» dialog: the part (subject, payment, account,
payout account, computed amounts) and the candidates, each with date, description and inflow,
the closest first, with a search field for others. Choosing one previews the linked entry: the
inflow, the gross and taxes, editable, and the difference from the computed net, marked when not
zero. Saving links it; `EntryVersionConflict` reloads the candidates with a message.

#### Scenario: Member links an imported payment
- **GIVEN** a due part paid to «Mono Black» and an imported inflow of the same amount the next day
- **WHEN** a member presses «Прив'язати», picks the first candidate and saves
- **THEN** the part shows «прив'язано ›» linking to the entry, and the entry now shows «Купони» with the subject instead of «Нерозібрані»

#### Scenario: Different amount is flagged
- **WHEN** a member picks a candidate whose inflow is 0.50 UAH less than the computed net
- **THEN** the preview marks the difference of −0.50 UAH and fills gross as the inflow plus the computed taxes
