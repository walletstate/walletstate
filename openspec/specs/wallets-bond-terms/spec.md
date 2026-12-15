# wallets-bond-terms Specification

## Purpose

Bond terms in the `wallets` module: the face value, issue and maturity dates and coupons of a `Bond` asset, managed by administrators for global bonds and by members for custom ones, the coupon and redemption payments they give the holdings schedule (`wallets-holdings`), Row-Level Security on the terms tables, and the terms section and dialog of the web app.

## Requirements

### Requirement: Bond terms fields and validation
`BondTerms` ([domain-model.md](../../../../project/architecture/domain-model.md#bondterms)) SHALL
be an optional 1:1 extension of an asset of type `Bond`. They are properties of the security, the
same for every holder, and live where the asset lives: global terms on a global asset, custom
terms on a custom asset of one wallet. The terms SHALL have:
- `asset`;
- `faceValue` and `faceAsset`: the principal per unit and the asset it is paid in;
- `issuedOn` and `maturesOn` (dates);
- `coupons`: a list of `{ date, amount }`, the coupon per unit paid on each date, ordered by
  `date`.

Amounts are sent as JSON strings.

| Field | Rule |
| --- | --- |
| asset | of type `Bond` (`BondAssetInvalid`, Conflict, 409) |
| `faceValue` | greater than 0 |
| `faceAsset` | an active asset not of type `Bond`: a global asset for a global bond; a global asset or a custom asset of the current wallet for a custom bond. Replacing terms may keep the face asset they already have even if it was retired since |
| `issuedOn`, `maturesOn` | `issuedOn` before `maturesOn` |
| `coupons` | at most 400; each `date` after `issuedOn` and on or before `maturesOn`, no two with the same `date`; `amount` greater than 0 |
| scale | `faceValue` has no more decimal places than the face asset's scale (2 when it has none); every coupon `amount`, a rate per unit, no more than 8 or that scale, whichever is larger |

Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (Invalid, 400). A face asset that does not satisfy its rule SHALL fail with
`BondFaceAssetInvalid` (Conflict, 409). An amount with more decimal places than its rule allows
SHALL fail with `BondTermsAmountsInvalid` (Conflict, 409) naming the field.

#### Scenario: Invalid fields are reported together
- **WHEN** a member sets terms with a face value of 0, a maturity before the issue date and two coupons on 10 June 2026
- **THEN** the response is `400` with `ValidationFailed` naming `faceValue`, `maturesOn` and `coupons[1].date`, and nothing is stored

#### Scenario: Terms only on bonds
- **WHEN** a member sets bond terms on a custom asset of type `RealEstate`
- **THEN** the response is `409` with `BondAssetInvalid`, and nothing is stored

#### Scenario: Coupon finer than the currency
- **WHEN** a member sets terms in UAH with a coupon of 82.855
- **THEN** the response is `200` and the coupon reads back as 82.855

#### Scenario: Coupon beyond eight decimal places
- **WHEN** a member sets terms in UAH with a coupon of 82.855000001
- **THEN** the response is `409` with `BondTermsAmountsInvalid` naming `coupons[0].amount`

#### Scenario: Face value finer than the currency
- **WHEN** a member sets terms in UAH with a face value of 1 000.005
- **THEN** the response is `409` with `BondTermsAmountsInvalid` naming `faceValue`

#### Scenario: Global bond pays in a global asset
- **WHEN** an administrator sets terms on a global bond with a custom asset of some wallet as `faceAsset`
- **THEN** the response is `409` with `BondFaceAssetInvalid`

### Requirement: Manage bond terms
Bond terms SHALL be managed by whoever manages the asset:
- `GET /api/assets/{assetId}/bond` (wallet route) returns the terms of a global asset or a custom
  asset of the current wallet (`200`).
- `PUT /api/assets/{assetId}/bond` (wallet route) sets or replaces the terms of a custom asset of
  the current wallet from `{ faceValue, faceAsset, issuedOn, maturesOn, coupons }` (`200` with the
  terms); for a global asset it is `AssetNotFound`.
- `DELETE /api/assets/{assetId}/bond` (wallet route) removes them (`204`).
- `GET`, `PUT` and `DELETE /api/admin/assets/{assetId}/bond` (admin routes) do the same for a
  global asset, without a wallet; for a custom asset they are `AssetNotFound`.

Replacing or removing terms SHALL NOT change recorded payments (see `wallets-holdings`).

Authorization: wallet routes for any member of the current wallet; admin routes for users with
the `Admin` role only (`AdminRequired`, 403). Declared errors: `ValidationFailed`;
`AssetNotFound` (NotFound, 404); `BondTermsNotFound` (NotFound, 404) on `GET` and `DELETE` when
the asset has no terms; `BondAssetInvalid`; `BondFaceAssetInvalid`; `BondTermsAmountsInvalid`.

#### Scenario: Administrator sets terms on a global bond
- **GIVEN** the global asset `UA4000238968` of type `Bond`
- **WHEN** an administrator sets its terms: face value 1 000 UAH, issued 10 January 2024, maturing 9 December 2026, coupons of 82.85 UAH on 10 June 2026 and 9 December 2026
- **THEN** the response is `200` with those terms, and a member of any wallet reads the same terms through `GET /api/assets/{assetId}/bond`

#### Scenario: Members cannot change global terms
- **WHEN** a member sets terms on the global asset `UA4000238968` through the wallet route
- **THEN** the response is `404` with `AssetNotFound`, and nothing changes

#### Scenario: Member sets terms on a custom bond
- **GIVEN** wallet W has the custom asset «Облігації Укрзалізниці» of type `Bond`
- **WHEN** a member of W sets its terms in USD
- **THEN** the response is `200`, and a member of wallet X reading them gets `404` with `AssetNotFound`

#### Scenario: Asset without terms
- **WHEN** a member reads the terms of a bond that has none
- **THEN** the response is `404` with `BondTermsNotFound`

### Requirement: Bond payments
The terms of a bond SHALL give the holdings schedule (`wallets-holdings`) its payments per unit, in
the face asset:
- a `Coupon` of `amount` on each coupon `date`, taxed by the holding's taxes;
- one `Redemption` of `faceValue` on `maturesOn`, untaxed, ordered after a coupon of the same date.

Like every holding payment, the redemption is split into parts, one per holding account. A
recorded redemption part SHALL be an `Exchange` entry dated like any holding payment, with the
postings:
- out of the part's account, its units, with the subject;
- `Conversion` + those units of the bond, and `Conversion` − the part's `gross` in the face asset;
- `gross` in the face asset to the part's payout account, with the subject.

A linked redemption part SHALL keep the inflow and replace the other postings with the part's
account − its units with the subject, `Conversion` + those units and `Conversion` − the inflow in
the face asset; the entry's kind becomes `Exchange`. A redemption is linked only to an inflow dated on
or after the pay date in the wallet's zone, so that the units leave the account after the day they
are counted on; an earlier one fails with `HoldingLinkEntryInvalid`.

#### Scenario: Coupons and redemption on the schedule
- **GIVEN** a holding of 30 units of `UA4000238968` with the terms above
- **WHEN** a member reads its schedule
- **THEN** it lists the coupons of 10 June and 9 December 2026 at 82.85 UAH per unit, then the redemption of 9 December 2026 at 1 000 UAH per unit with gross 30 000 UAH and no taxes

#### Scenario: Member records the redemption
- **GIVEN** the wallet holds 20 units on «Mono ОВДП» paid to «Mono Black» and 10 on «ICU Broker» paid to «ICU UAH», and the redemption of 9 December 2026 is due
- **WHEN** a member records both parts
- **THEN** one `Exchange` entry has «Mono ОВДП» −20 `UA4000238968`, `Conversion` +20 `UA4000238968`, `Conversion` −20 000 UAH and «Mono Black» +20 000 UAH, and another has «ICU Broker» −10, `Conversion` +10, `Conversion` −10 000 UAH and «ICU UAH» +10 000 UAH
- **AND** afterwards the wallet holds no units of the bond, and the redemption is `Closed`

#### Scenario: Member links an imported redemption
- **GIVEN** the due redemption part of 20 units on «Mono ОВДП» paid to «Mono Black», and an imported entry «Mono Black» +20 000 UAH against «Нерозібрані»
- **WHEN** a member links it
- **THEN** the entry becomes an `Exchange` with «Mono Black» +20 000 UAH, «Mono ОВДП» −20 `UA4000238968` with the subject, `Conversion` +20 `UA4000238968` and `Conversion` −20 000 UAH

#### Scenario: Redemption inflow before the pay date
- **GIVEN** the due redemption of 9 December 2026 and an imported inflow of the same amount dated 6 December 2026
- **WHEN** a member links it
- **THEN** the response is `409` with `HoldingLinkEntryInvalid`, and the inflow is not among the redemption's candidates

### Requirement: Asset type locked by bonds
The type of an asset SHALL NOT change while it would strand bond data:
- an asset with bond terms, or the link of a subject with holding settings, keeps the type `Bond`;
- an asset used as the `faceAsset` of any bond terms cannot become a `Bond`.

`PUT /api/assets/{assetId}` SHALL refuse such a change to a custom asset with `AssetTypeLocked`
(Conflict, 409) and change nothing; other fields can still be updated. A global asset's type never
changes (see `wallets-assets`, «Global assets administration»), so a global bond and a global face
asset are covered for every wallet.

#### Scenario: Bond with terms keeps its type
- **GIVEN** the custom bond «Облігації Укрзалізниці» has terms
- **WHEN** a member updates it with type `Stock`
- **THEN** the response is `409` with `AssetTypeLocked`, and renaming it while keeping `Bond` succeeds

#### Scenario: Face asset cannot become a bond
- **GIVEN** a custom asset used as the face asset of a custom bond's terms
- **WHEN** a member updates that asset with type `Bond`
- **THEN** the response is `409` with `AssetTypeLocked`

### Requirement: Bond terms isolation in the database
Bond terms and coupons SHALL follow the assets: rows of a custom asset are confined to its wallet,
rows of a global asset are readable by every transaction and writable only by a transaction
without a wallet.

#### Scenario: Global terms are read-only in a wallet
- **WHEN** a transaction for wallet W updates the coupons of a global bond
- **THEN** the database refuses it, while it can read them

#### Scenario: Custom terms are private
- **WHEN** a transaction for wallet X reads the terms of W's custom bond
- **THEN** it sees no row

### Requirement: Bond terms in the UI
The web app SHALL implement the approved mockups (`design/bonds/`). The asset detail page of a
`Bond` asset SHALL show «Умови облігації»: the face value and its asset, the issue and maturity
dates, and the payments per unit (each coupon, then the redemption), or a note that the terms are
not set. Coupons per unit are shown with every stored digit (the per-unit form of
`design-system`'s amount display).
- For a custom bond, members edit them with «Умови облігації…»; for a global bond they are
  read-only in the wallet, and an administrator edits them on the admin asset page
  (`admin/assets/:assetId`) with the same dialog.
- The «Умови облігації» dialog has the face value and its asset, the issue and maturity dates and
  the coupon rows of «Дата» and «Купон на одиницю», added and removed. «Згенерувати купони» asks
  for the annual rate and the payments per year (1, 2, 4 or 12) and replaces the rows: dates step
  back from maturity by 12 / n months while they are after the issue date, each coupon
  `faceValue × rate / 100 / n` rounded half-up to the face asset's scale. The rows stay editable.
- The dialog can remove the terms after a confirmation. Server errors are shown on their fields.

#### Scenario: Administrator generates coupons
- **WHEN** an administrator opens «Умови облігації…» on the admin page of `UA4000238968`, enters face value 1 000 UAH, issued 10 January 2024, maturing 9 December 2026, generates coupons at 16.57 % twice a year, and saves
- **THEN** the dialog has coupons of 82.85 UAH on 9 December 2026, 9 June 2026, 9 December 2025, 9 June 2025, 9 December 2024 and 9 June 2024 before saving, and the asset page of every wallet shows them after it

#### Scenario: Global terms are read-only for members
- **WHEN** a member opens the asset page of a global bond with terms
- **THEN** «Умови облігації» lists the payments with no «Умови облігації…» action

### Requirement: Bond terms match their asset in the database
The database SHALL refuse bond terms whose asset is not a `Bond` or has another owner, coupons whose owner is not the
terms', and a face asset that is neither global nor of the bond's owner. It SHALL refuse changing the type of a bond
that has terms. Global bonds are covered as well.

#### Scenario: Terms on another type or owner
- **WHEN** bond terms are inserted for an asset that is not a bond, or with an owner other than the asset's
- **THEN** the database refuses the row

#### Scenario: Wallet coupon on a global bond
- **WHEN** a transaction of a wallet inserts a coupon for a global bond
- **THEN** the database refuses the row

#### Scenario: Face asset of another owner
- **WHEN** terms name a face asset that is another wallet's custom asset, or a global bond names a custom one
- **THEN** the database refuses the row

#### Scenario: Type changed under the terms
- **WHEN** the type of a bond with terms is changed directly in the database
- **THEN** the database refuses the change
