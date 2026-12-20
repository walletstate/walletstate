## ADDED Requirements

### Requirement: Accounts screen on a date
«Рахунки» SHALL have a date «Станом на», today by default, per the approved mockups (`design/analytics-groupings/`). It is
kept in the address as `date=YYYY-MM-DD`, nothing meaning now. A later date than today in the wallet's zone cannot be chosen, and
such a date, today itself or an invalid one is dropped from the address.

On a past date the balances of the accounts, their values in the reporting currency, the sums of the folders and the
net worth with what is not counted SHALL be those at the end of that day in the wallet's zone, at the prices known then
(`at` of **Balances** in `wallets-entries` and of **Valuation** in `wallets-prices`). Names, folders and order are the present ones.
An archived account with a balance on that date SHALL be shown, marked «В архіві», also without «Показати архівні», so that the rows
add up to the net worth.

The screen SHALL say above the tree that it shows a past date, name the date, and offer «Повернутися до сьогодні»; this is not told by colour
alone. While a date loads the figures of another date SHALL NOT be shown under it. A failure is shown in place of the figures with a retry,
and the date can still be changed.

A link to an account page keeps the date. «Категорії» and «Об'єкти» have no date.

#### Scenario: Balances of a past date
- **GIVEN** Mono Black had 5 000 UAH at the end of 30 November and has 4 189,26 UAH now
- **WHEN** a member opens «Рахунки» and chooses 30 November
- **THEN** Mono Black shows 5 000,00 ₴, the screen says «Станом на 30.11.2026», and after «Повернутися до сьогодні» it shows 4 189,26 ₴

#### Scenario: Net worth at the prices of the date
- **GIVEN** Bank USD holds 1 000 USD since October, 1 USD was 41 UAH at the end of 31 October and is 42 UAH now
- **WHEN** a member chooses 31 October
- **THEN** Bank USD shows ≈ 41 000 ₴ and the net worth counts it so

#### Scenario: Date in a link
- **WHEN** a member opens `/accounts?date=2026-11-30` and reloads
- **THEN** the balances are those of 30 November

#### Scenario: Date that cannot be shown
- **GIVEN** it is 20 December 2026
- **WHEN** a member opens `/accounts?date=2027-01-01`, and then `/accounts?date=abc`
- **THEN** the current balances are shown and `date` is gone from the address

#### Scenario: Account archived since
- **GIVEN** Privat had 900 UAH on 30 November and was emptied and archived in December
- **WHEN** a member chooses 30 November without «Показати архівні»
- **THEN** Privat is in the tree with 900,00 ₴ and «В архіві»

#### Scenario: To the account and back
- **WHEN** a member chooses 30 November, opens Mono Black and goes back
- **THEN** the account page shows the balance on 30 November, and «Рахунки» is still on that date
