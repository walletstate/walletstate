## ADDED Requirements

### Requirement: Conversion by market prices
The system SHALL also convert by market prices: by the steps of **Conversion** over the **allowed** prices only. A price between
two global assets is allowed when its source is `Market`; a price with a custom asset on either side is allowed whatever its source.
When these steps give no path, the amount SHALL be converted by **Conversion** over all prices and reported as valued by own prices; when
that has no path either, it is unconverted. An amount in the target asset itself is never reported so. The rule holds for one instant and
for many (**Conversion at many instants**), and an instant uses no later price.

#### Scenario: Own exchange left out
- **GIVEN** a market price USD → UAH 41.5 at T−2 and a derived one of 42.3 at T−1
- **WHEN** 100 USD is converted to UAH at T by market prices
- **THEN** the result is 4 150 UAH, and it is not reported as valued by own prices

#### Scenario: Manual price of a global asset left out
- **GIVEN** a global fund with a market price of 100 UAH at T−2 and a manual one of 110 UAH at T−1
- **WHEN** 1 unit is converted to UAH at T by market prices
- **THEN** the result is 100 UAH

#### Scenario: Market path before an own pair price
- **GIVEN** pivots USD, UAH, market prices BTC → USD 90 000 and USD → UAH 41.5, and a derived price BTC → UAH 3 000 000
- **WHEN** 0.1 BTC is converted to UAH by market prices
- **THEN** the result is 373 500 UAH, through USD

#### Scenario: Custom asset through a market rate
- **GIVEN** a manual price «Квартира» → USD 80 000, a market price USD → UAH 41.5 and a later derived one of 42.3
- **WHEN** 1 «Квартира» is converted to UAH by market prices
- **THEN** the result is 3 320 000 UAH, and it is not reported as valued by own prices

#### Scenario: No market price
- **GIVEN** a global bond whose only price is a derived one of 1 050 UAH
- **WHEN** 10 units are converted to UAH by market prices
- **THEN** the result is 10 500 UAH, reported as valued by own prices

#### Scenario: No price at all
- **WHEN** an asset without any price at or before T is converted by market prices
- **THEN** the amount comes back unconverted, and is not reported as valued by own prices

## MODIFIED Requirements

### Requirement: Valuation
`GET /api/valuation?at=<instant>&in=<assetId>&prices=<all|market>` (wallet route; `at` defaults to now, `in` to the
wallet's reporting currency, `prices` to `all`) SHALL take the balances at `at` of the current wallet's `Asset` and
`Liability` accounts and convert each into `in` by **Conversion**, or with `prices=market` by **Conversion by market prices**. It SHALL return
`{ asset, at, total, unconverted, ownPriced, accounts }`:
- `accounts` holds `{ account, total, unconverted, ownPriced }` per account that has a balance;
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
