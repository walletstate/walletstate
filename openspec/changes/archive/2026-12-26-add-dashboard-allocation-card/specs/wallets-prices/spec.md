## MODIFIED Requirements

### Requirement: Valuation
`GET /api/valuation?at=<instant>&in=<assetId>&prices=<all|market>` (wallet route; `at` defaults to now, `in` to the
wallet's reporting currency, `prices` to `all`) SHALL take the balances at `at` of the current wallet's `Asset` and
`Liability` accounts and convert each into `in` by **Conversion**, or with `prices=market` by **Conversion by market prices**. It SHALL return
`{ asset, at, total, unconverted, ownPriced, accounts }`:
- `accounts` holds `{ account, total, unconverted, ownPriced, assets }` per account that has a balance;
- `assets` of an account lists `{ asset, amount, value }` for each asset with a balance other than zero, ordered by id: the balance and what it is worth in `in`, null when it has no price;
  the values of an account add up to its `total`;
- `total` is the sum of the converted amounts;
- `unconverted` lists `{ asset, amount }` summed per asset, without an asset whose balances cancel out;
- `ownPriced` lists the ids of the assets with a balance other than zero that fell back to all prices; it is empty with `all`.

With no `in` and no reporting currency the response is `ValuationAssetRequired` (409). An `in`
the wallet cannot see is `AssetNotFound` (404). Another value of `prices` is `ValidationFailed` (400) naming it.

#### Scenario: Net worth in the reporting currency
- **GIVEN** reporting currency UAH, Mono Black 4 189.26 UAH, Bank USD 2 000 USD, a credit card −5 000 UAH, and USD → UAH 41.5
- **WHEN** a member reads the valuation
- **THEN** the total is 82 189.26 UAH, Bank USD is valued at 83 000 UAH, and nothing is unconverted

#### Scenario: Unpriced balance stays apart
- **GIVEN** an account holding 1 «Квартира» with no price
- **WHEN** a member reads the valuation
- **THEN** that account's total leaves it out, and both its `unconverted` and the top-level `unconverted` hold 1 Квартира

#### Scenario: No reporting currency
- **GIVEN** W has no reporting currency
- **WHEN** a member reads the valuation without `in`
- **THEN** the response is `409` with `ValuationAssetRequired`

#### Scenario: Valued by market prices
- **GIVEN** 10 units of the global fund «Fund A», its market price 100 UAH of yesterday, and an exchange of today at 104 UAH each
- **WHEN** a member reads the valuation, and then with `prices=market`
- **THEN** the first total is 1 040 UAH and the second 1 000 UAH, and `ownPriced` is empty in both

#### Scenario: Own price named per account
- **GIVEN** a brokerage account with 10 units of a global bond priced only by an exchange at 1 050 UAH, and a bank account with 500 UAH
- **WHEN** a member reads the valuation with `prices=market`
- **THEN** the total is 11 000 UAH, and the bond is in `ownPriced` of the answer and of the brokerage account, not of the bank account

#### Scenario: Other wallets' prices
- **GIVEN** a global bond without market prices, held in W without a price and exchanged in wallet X
- **WHEN** a member of W reads the valuation with `prices=market`
- **THEN** the bond is in `unconverted`, and nothing of X is used

#### Scenario: Assets of an account
- **GIVEN** a brokerage account with 1 000 UAH, 10 units of «Fund A» at 100 UAH and 1 «Квартира» without a price
- **WHEN** a member reads the valuation in UAH
- **THEN** its `assets` are UAH with 1 000 worth 1 000, «Fund A» with 10 worth 1 000 and «Квартира» with 1 and a null value, and its total is 2 000 UAH

#### Scenario: Assets by market prices
- **GIVEN** 10 units of «Fund A», its market price 100 UAH of yesterday, and an exchange of today at 104 UAH each
- **WHEN** a member reads the valuation with `prices=market`
- **THEN** «Fund A» in `assets` is worth 1 000 UAH
