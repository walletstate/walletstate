## ADDED Requirements

### Requirement: Custom period fields show whole dates
The two date fields of «Свій період» SHALL show the whole date, its placeholder and the calendar
button without overlap wherever the filter panel is placed (the filter column or a sheet).

#### Scenario: A custom period in the filter column
- **WHEN** a member picks «Свій період» on «Операції» at 1800 px (the filter column is shown) and enters 15.12.2026 in «Від»
- **THEN** «Від» reads 15.12.2026 in full, and the empty «До» below it shows its whole placeholder beside the calendar button

#### Scenario: A custom period in the filter sheet
- **WHEN** a member opens «Фільтри» on «Операції» at 1280 px, picks «Свій період» and enters 01.12.2026 and 15.12.2026
- **THEN** both dates read in full
