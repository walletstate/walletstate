## MODIFIED Requirements

### Requirement: Conversion
The system SHALL convert an amount of asset A into asset B at instant T for a wallet, using the
prices visible to it, in this order:

1. **Identity**: if A = B the amount is unchanged.
2. **Pair**: otherwise take the price with the latest `at` at-or-before T among the prices
   A → B and B → A of every source. A → B multiplies by `value`, and B → A divides by it. When
   prices share that latest instant, `Manual` wins over `Derived`, `Derived` over `Market`, and
   direct over inverse.
3. **One pivot**: otherwise, for each pivot P in order that is neither A nor B, convert A → P and
   P → B, each by step 2 at T; the first P for which both legs have a price is used.
4. **Two pivots**: otherwise, for each ordered pair of different pivots P1, P2 (by P1's place in
   the order, then P2's) neither of which is A or B, convert A → P1, P1 → P2 and P2 → B, each by
   step 2 at T; the first pair for which all three legs have a price is used.
5. **No path**: otherwise the amount is **unconverted**. It is reported with its asset, and
   never as zero or as an error.

Full precision is kept throughout; rounding is display only. The pivots are, in order, the active
global assets with identifier `iso4217` equal to the codes of `PRICES_PIVOTS` (a comma-separated
list, default `USD,UAH`; blanks and repeats are ignored); a code with no such asset is left out,
and with no pivot steps 3 and 4 are skipped. `wallets.api` SHALL publish conversion of many
amounts at one instant.

#### Scenario: Nearest at-or-before
- **GIVEN** USD → UAH market prices at T−2 (41.0) and T−1 (41.5) and at T+1 (42.0)
- **WHEN** 100 USD is converted to UAH at T
- **THEN** the result is 4 150 UAH

#### Scenario: Inverse price
- **GIVEN** only a UAH → USD price 0.025 at or before T
- **WHEN** 100 USD is converted to UAH at T
- **THEN** the result is 4 000 UAH

#### Scenario: A fresher market price beats an old exchange
- **GIVEN** a derived UAH → USD price from an exchange at T−30 and a market USD → UAH price at T−1
- **WHEN** USD is converted to UAH at T
- **THEN** the market price is used

#### Scenario: Through the pivot
- **GIVEN** pivots USD, UAH, market prices BTC → USD 91 000 and USD → UAH 41.5, and no price between BTC and UAH
- **WHEN** 0.1 BTC is converted to UAH at T
- **THEN** the result is 377 650 UAH

#### Scenario: Between two currencies priced in hryvnias
- **GIVEN** pivots USD, UAH, market prices USD → UAH 41.5 and EUR → UAH 48.14, and no price between EUR and USD
- **WHEN** 100 EUR is converted to USD at T
- **THEN** the result is 116 USD, through UAH

#### Scenario: A manual price in hryvnias valued in another currency
- **GIVEN** pivots USD, UAH, a manual price «Квартира» → UAH 3 320 000 and a market price USD → UAH 41.5
- **WHEN** 1 «Квартира» is converted to USD at T
- **THEN** the result is 80 000 USD

#### Scenario: Through both pivots
- **GIVEN** pivots USD, UAH, market prices BTC → USD 91 000, USD → UAH 41.5 and EUR → UAH 48.14, and no price between BTC and EUR or between EUR and USD
- **WHEN** 0.1 BTC is converted to EUR at T
- **THEN** the result is 9 100 × 41.5 / 48.14 EUR (BTC → USD → UAH → EUR), kept at full precision

#### Scenario: The first pivot first
- **GIVEN** pivots USD, UAH, and for asset X the prices X → USD 2, USD → EUR 0.9, X → UAH 90 and UAH → EUR 0.021
- **WHEN** 1 X is converted to EUR at T
- **THEN** the result is 1.8 EUR, through USD

#### Scenario: One pivot before two
- **GIVEN** pivots USD, UAH, and for asset X the prices X → USD 2, USD → UAH 41.5, X → UAH 90 and UAH → EUR 0.021, and no price between USD and EUR
- **WHEN** 1 X is converted to EUR at T
- **THEN** the result is 1.89 EUR, through UAH alone, not 1.743 EUR through USD and UAH

#### Scenario: A pivot missing from the catalogue
- **GIVEN** `PRICES_PIVOTS` is `USD,UAH`, no active global asset has `iso4217` UAH, and market prices EUR → UAH and USD → UAH exist
- **WHEN** EUR is converted to USD at T
- **THEN** the amount comes back unconverted, in EUR

#### Scenario: No path
- **GIVEN** a custom asset with no price at or before T
- **WHEN** it is converted to UAH at T
- **THEN** the amount comes back unconverted, in its own asset

## ADDED Requirements

### Requirement: Valuation in any currency
Valuation (see **Valuation**) SHALL use the conversion with every pivot, so a wallet whose
reporting currency or requested `in` is UAH, USD or EUR gets one total for balances in any of
them, in assets priced against either pivot (crypto in USD, funds and bonds in UAH) and in
custom assets priced manually against a pivot.

#### Scenario: Net worth in euros
- **GIVEN** pivots USD, UAH, reporting currency EUR, accounts holding 41 500 UAH, 1 000 USD, 0.1 BTC and 10 units of a fund, and market prices USD → UAH 41.5, EUR → UAH 48.14, BTC → USD 91 000 and fund → UAH 1 000
- **WHEN** a member reads the valuation
- **THEN** every account is converted into EUR and nothing is unconverted
