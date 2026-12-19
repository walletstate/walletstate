## ADDED Requirements

### Requirement: Conversion at many instants
The system SHALL convert many amounts, each at its own instant, into one asset within one request. Every
result SHALL equal what **Conversion** gives for that amount at that instant, the choice of
prices, pivots and unconverted amounts included. The prices SHALL be read once for the whole span of instants,
not once per instant, and no rate is stored.

#### Scenario: The same as one by one
- **GIVEN** manual, derived and market prices of several pairs at different instants, pivots among them
- **WHEN** amounts of several assets are converted at many instants at once
- **THEN** each result equals the conversion of that amount alone at its instant

#### Scenario: Price before the span
- **GIVEN** the only price USD → UAH is 41 on 1 October
- **WHEN** 100 USD of 5 November and 100 USD of 20 November are converted to UAH
- **THEN** both are 4 100 UAH

#### Scenario: First price inside the span
- **GIVEN** the first price of «Квартира» is set on 10 November
- **WHEN** amounts of it on 5 and 15 November are converted
- **THEN** the first comes back unconverted and the second is converted

## MODIFIED Requirements

### Requirement: Valuation
`GET /api/valuation?at=<instant>&in=<assetId>` (wallet route; `at` defaults to now, `in` to the
wallet's reporting currency) SHALL take the balances at `at` of the current wallet's `Asset` and
`Liability` accounts and convert each by **Conversion** into `in`. It SHALL return
`{ asset, at, total, unconverted, accounts }`:
- `accounts` holds `{ account, total, unconverted }` per account that has a balance;
- `total` is the sum of the converted amounts;
- `unconverted` lists `{ asset, amount }` summed per asset, without an asset whose balances cancel out.

With no `in` and no reporting currency the response is `ValuationAssetRequired` (409). An `in`
the wallet cannot see is `AssetNotFound` (404).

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
