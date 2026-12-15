# wallets-distributions Specification

## Purpose

Announced distributions and dividends in the `wallets` module: the payment frequency and the dated payments per unit of `Fund` and `Stock` assets, managed by administrators for global assets and by members for custom ones, the payments and forecast they give the holdings schedule (`wallets-holdings`), Row-Level Security on the distribution tables, and the «Виплати» section and dialog of the web app.

## Requirements

### Requirement: Distributions fields and validation
`Distributions` ([domain-model.md](../../../../project/architecture/domain-model.md#distributions))
SHALL be an optional 1:1 extension of an asset of type `Fund` or `Stock`, the same for every
holder, living where the asset lives: global on a global asset, custom on a custom asset of one
wallet. They SHALL have:
- `asset`;
- `frequency`: `Monthly` | `Quarterly` | `SemiAnnual` | `Annual` | `Irregular`;
- `payments`: a list of `{ recordDate?, payDate, amount, asset }`, the amount per unit paid on
  `payDate` to the holders on `recordDate`, in `asset`, ordered by `payDate`.

Amounts are sent as JSON strings.

| Field | Rule |
| --- | --- |
| asset | of type `Fund` or `Stock` (`DistributionsAssetInvalid`, Conflict, 409) |
| `payments` | at most 600; no two with the same `payDate`; `recordDate`, when set, on or before `payDate`; `amount` greater than 0 |
| `payments[].asset` | an active asset not of type `Bond`, `Fund` or `Stock`: a global asset for a global fund or stock; a global asset or a custom asset of the current wallet for a custom one. Replacing may keep a payment asset that was retired since |
| scale | every `amount` has no more decimal places than 8 or its payment asset's scale (2 when it has none), whichever is larger |

Bodies SHALL be validated field by field, reporting every invalid field at once as
`ValidationFailed` (Invalid, 400). A payment asset that does not satisfy its rule SHALL fail with
`DistributionPaymentAssetInvalid` (Conflict, 409) naming the field. An amount with more decimal
places than that SHALL fail with `DistributionsAmountsInvalid` (Conflict, 409) naming the field.
The amount is a rate per unit: only the holding's `gross` and taxes are rounded to the payment
asset's scale (see `wallets-holdings`). Field indexes follow the request body's order.

#### Scenario: Invalid fields are reported together
- **WHEN** a member sends two payments paid on 20 June 2026, and one with record date 25 June and pay date 20 May 2026
- **THEN** the response is `400` with `ValidationFailed` naming `payments[1].payDate` and `payments[2].recordDate`, and nothing is stored

#### Scenario: Distributions only on funds and stocks
- **WHEN** a member sets distributions on a custom asset of type `Bond`
- **THEN** the response is `409` with `DistributionsAssetInvalid`

#### Scenario: Amount finer than the currency
- **WHEN** an administrator sets a distribution of 0.0835 UAH per unit on «Inzhur REIT»
- **THEN** the response is `200` and the payment's amount reads back as 0.0835

#### Scenario: Rate beyond eight decimal places
- **WHEN** an administrator sets a distribution of 0.083500001 UAH per unit
- **THEN** the response is `409` with `DistributionsAmountsInvalid` naming `payments[0].amount`

### Requirement: Manage distributions
Distributions SHALL be managed by whoever manages the asset:
- `GET /api/assets/{assetId}/distributions` (wallet route) returns those of a global asset or a
  custom asset of the current wallet (`200`).
- `PUT /api/assets/{assetId}/distributions` (wallet route) sets or replaces those of a custom asset
  of the current wallet from `{ frequency, payments }` (`200`); for a global asset it is
  `AssetNotFound`.
- `DELETE /api/assets/{assetId}/distributions` (wallet route) removes them (`204`).
- `GET`, `PUT` and `DELETE /api/admin/assets/{assetId}/distributions` (admin routes) do the same for
  a global asset, without a wallet; for a custom asset they are `AssetNotFound`.

Replacing or removing distributions SHALL NOT change recorded payments (see `wallets-holdings`).

Authorization: wallet routes for any member of the current wallet; admin routes for users with
the `Admin` role only (`AdminRequired`, 403). Declared errors: `ValidationFailed`; `AssetNotFound`
(NotFound, 404); `DistributionsNotFound` (NotFound, 404) on `GET` and `DELETE` when the asset has
none; `DistributionsAssetInvalid`; `DistributionPaymentAssetInvalid`;
`DistributionsAmountsInvalid`.

#### Scenario: Administrator announces a fund distribution
- **GIVEN** the global fund «Inzhur REIT» of type `Fund`
- **WHEN** an administrator sets frequency `Monthly` and a payment of 1.10 UAH with record date 31 May 2026 and pay date 20 June 2026
- **THEN** the response is `200`, and a member of any wallet reads the same through `GET /api/assets/{assetId}/distributions`

#### Scenario: Members cannot change global distributions
- **WHEN** a member sets distributions on «Inzhur REIT» through the wallet route
- **THEN** the response is `404` with `AssetNotFound`, and nothing changes

#### Scenario: Member manages a custom fund
- **GIVEN** wallet W has the custom fund «ULIS Systematic» of type `Fund`
- **WHEN** a member of W sets its distributions quarterly in UAH
- **THEN** the response is `200`, and a member of wallet X reading them gets `404` with `AssetNotFound`

### Requirement: Distribution payments and forecast
The distributions of a fund or a stock SHALL give the holdings schedule (`wallets-holdings`) its
payments per unit, all taxable and recorded as the general taxable payment:
- each announced payment, with its `recordDate`, `payDate`, `amount` and `asset`, of type
  `Distribution` for a `Fund` and `Dividend` for a `Stock`;
- a **forecast**: after the last announced payment, the same `amount` and `asset` repeated at the
  `frequency` (1, 3, 6 or 12 months, counted from the last pay date, the day clamped to the month's
  end), without a record date, for the dates after today up to 12 months after today, each with
  `forecast` true. `Irregular`, or no announced payment, gives no forecast.

#### Scenario: Monthly fund forecast
- **GIVEN** «Inzhur REIT» is `Monthly` with the last announced payment of 1.10 UAH on 20 June 2026
- **WHEN** a member reads a holding's schedule on 21 June 2026
- **THEN** it has forecast distributions on the 20th of each month from July 2026 to June 2027

#### Scenario: Quarterly fund forecast skips past dates
- **GIVEN** a `Quarterly` fund whose last announced payment was on 31 January 2026
- **WHEN** a member reads a holding's schedule on 21 June 2026
- **THEN** its forecast distributions are dated 31 July 2026, 31 October 2026, 31 January 2027 and 30 April 2027

#### Scenario: Stock dividends
- **GIVEN** a global stock with an announced dividend of 0.25 USD per share
- **WHEN** a member reads a holding of it
- **THEN** the payment's type is `Dividend` and its taxes are those of the holding's settings

### Requirement: Asset type locked by distributions
The type of an asset SHALL NOT change while it would strand distribution data:
- an asset with distributions, or the link of a subject with holding settings, keeps its type
  (`Fund` or `Stock`);
- an asset used as the payment asset of any distributions cannot become a `Bond`, `Fund` or
  `Stock`.

`PUT /api/assets/{assetId}` SHALL refuse such a change to a custom asset with `AssetTypeLocked`
(Conflict, 409) and change nothing. A global asset's type never changes (see `wallets-assets`,
«Global assets administration»), so a global fund or stock and a global payment asset are covered
for every wallet.

#### Scenario: Fund with distributions keeps its type
- **GIVEN** the custom fund «ULIS Systematic» has distributions
- **WHEN** a member updates it with type `Stock`
- **THEN** the response is `409` with `AssetTypeLocked`

### Requirement: Distributions isolation in the database
Distributions and their payments SHALL follow the assets: rows of a custom asset are confined to
its wallet, rows of a global asset are readable by every transaction and writable only by a
transaction without a wallet.

#### Scenario: Global distributions are read-only in a wallet
- **WHEN** a transaction for wallet W updates the payments of a global fund
- **THEN** the database refuses it, while it can read them

#### Scenario: Custom distributions are private
- **WHEN** a transaction for wallet X reads the distributions of W's custom fund
- **THEN** it sees no row

### Requirement: Distributions in the UI
The web app SHALL implement the approved mockups (`design/distributions/`). The asset detail page
of a `Fund` or `Stock` asset SHALL show «Виплати»: the frequency and the announced payments (record
date, pay date, amount per unit), newest first, or a note that none are announced. Amounts per
unit are shown with every stored digit (the per-unit form of `design-system`'s amount display).
- For a custom asset, members edit them with «Виплати…»; for a global one they are read-only in the
  wallet, and an administrator edits them on the admin asset page (`admin/assets/:assetId`) with
  the same dialog.
- The «Виплати» dialog has the frequency and the payment rows of «Дата реєстру», «Дата виплати»,
  «На одиницю» and the payment asset, added and removed; «Нова виплата» adds a row prefilled with
  the next date at the frequency and the last row's amount and asset.
- The dialog can remove the distributions after a confirmation. Server errors are shown on their
  fields.

#### Scenario: Administrator adds the next monthly distribution
- **GIVEN** «Inzhur REIT» is `Monthly` with its last payment on 20 June 2026 at 1.10 UAH
- **WHEN** an administrator opens «Виплати…» on its admin page, presses «Нова виплата», sets the amount to 1.15 and saves
- **THEN** the new row was prefilled with pay date 20 July 2026 and 1.10 UAH, and the asset page of every wallet lists 1.15 UAH on 20 July 2026

#### Scenario: Administrator enters a fine rate
- **WHEN** an administrator opens «Виплати…» on the admin page of «Inzhur REIT», sets a payment of 0.0835 UAH and saves
- **THEN** the dialog accepts it, and «Виплати» on the asset page reads «0,0835 ₴»

#### Scenario: Global distributions are read-only for members
- **WHEN** a member opens the asset page of «Inzhur REIT»
- **THEN** «Виплати» lists the payments with no «Виплати…» action

### Requirement: Distributions match their asset in the database
The database SHALL refuse distributions whose asset is not a `Fund` or `Stock` or has another owner, payments whose
owner is not the distributions', and a payment asset that is neither global nor of that owner. It SHALL refuse
changing the type of an asset that has distributions. Global assets are covered as well.

#### Scenario: Distributions on another type or owner
- **WHEN** distributions are inserted for an asset that is neither a fund nor a stock, or with an owner other than the asset's
- **THEN** the database refuses the row

#### Scenario: Payment asset of another owner
- **WHEN** a payment names another wallet's custom asset, or a payment of a global fund names a custom one
- **THEN** the database refuses the row

#### Scenario: Type changed under the distributions
- **WHEN** the type of a fund with distributions is changed directly in the database
- **THEN** the database refuses the change
