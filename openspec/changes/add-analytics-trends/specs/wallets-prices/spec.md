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
