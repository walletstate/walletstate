## MODIFIED Requirements

### Requirement: Account page
Opening an account from «Рахунки» SHALL show the account page: its name and type, the balance
per asset at a date (today by default), and the register newest first with the running
balance per row, «Фільтри» (see «Filters on the account page») and «Показати ще». A register row
opens its entry and shows its date with the year when it is not the current one («26.11.2025
14:32», «26.11 14:32» this year). The page of an `Income` category shows its balance, register
amounts and running balances with the opposite sign, as «Доходи» does.

The date of the balance SHALL be kept in the address as `date=YYYY-MM-DD`, nothing meaning today; an invalid one is dropped from it. It does
not filter the register. The link back to «Рахунки» SHALL keep a past date, the links back to «Категорії» do not.

#### Scenario: Balance at an earlier date
- **WHEN** a member opens Mono Black and sets the date to 5 March
- **THEN** the balances show the sums up to the end of 5 March in the wallet's zone

#### Scenario: Register date of an earlier year
- **GIVEN** today is 3 December 2026 and Mono Black has entries on 26 November 2026 at 14:32 and 26 November 2025 at 09:10
- **WHEN** a member opens Mono Black
- **THEN** the rows read «26.11 14:32» and «26.11.2025 09:10»

#### Scenario: Date of the balance survives a reload
- **WHEN** a member opens Mono Black, sets the date to 5 March, adds a filter to the register and reloads
- **THEN** the balances are still those of 5 March and the register is still filtered
