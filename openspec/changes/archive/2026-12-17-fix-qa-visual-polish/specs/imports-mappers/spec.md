## ADDED Requirements

### Requirement: Lookup records table is readable
The records table of the lookup page SHALL be readable at the form page width: the matcher select
shows the whole name of every matcher type, the target takes the room left over, and the headers
stay on one line. «вище» shows an upward arrow and «нижче» a downward one; a move that is not
possible (the first record up, the last down) is disabled.

#### Scenario: The records table reads at a glance
- **GIVEN** a lookup with the records «Містить» «сільпо» → «Продукти, супермаркети» and «Діапазон» 5811–5814 → «Ресторани»
- **WHEN** a member opens it at 1440 px
- **THEN** «Містить», «Діапазон» and both targets are shown whole, the headers are on one line, and the first record's «вище» shows an upward arrow and is disabled
