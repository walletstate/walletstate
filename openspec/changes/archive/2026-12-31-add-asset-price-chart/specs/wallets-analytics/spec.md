## MODIFIED Requirements

### Requirement: Charts
Charts SHALL be components of the design system, usable by any screen, in two forms: bars (income and
expenses in pairs, one of them alone, or their result alone, below the zero line when negative) and a line with its area (a value over time). Each SHALL:
- draw its values on an axis with round amounts that all read differently, zero included for bars, and dates of the step under it;
- mark a point with `complete` false apart from the others, not by colour alone;
- show the dates and exact amounts of a point on hover, tap, and the arrow keys, `Home` and `End` when focused,
  and read them out to screen readers;
- have a legend when it has more than one series or marked points, and tell them apart not by colour alone;
- on a line, draw a step without a value as a dashed level line at the last known one, never as a value of its own: marking skips it and the table has no row for it;
- have a text name and a table of the same figures, opened by «Показати таблицею»;
- fit a phone without sideways scrolling, and work in the light and the dark theme.

Amounts in the readout and the table SHALL be formatted from the exact decimals, never from the drawn position.

#### Scenario: Reading a chart by keyboard
- **GIVEN** the chart of a year by months in focus
- **WHEN** a member presses the right arrow
- **THEN** the next month is marked, and its dates, income, expenses and result are shown and read out

#### Scenario: The same figures as a table
- **WHEN** a member chooses «Показати таблицею»
- **THEN** every point is a row with its dates and amounts, and the unfinished one is marked «неповний»

#### Scenario: Bars of expenses alone
- **GIVEN** a chart of only the expenses of a year by months
- **WHEN** a member marks a month and then chooses «Показати таблицею»
- **THEN** both show the dates and the expenses, without income and without a result

#### Scenario: Bars of the result
- **GIVEN** a chart of only the result of a year by months, one month of it negative
- **WHEN** a member marks that month and then chooses «Показати таблицею»
- **THEN** the readout shows its dates and the result with a minus, and the table the income, the expenses and the result of every month

#### Scenario: Steps without a value
- **GIVEN** a line by days with values on Monday and Thursday only
- **WHEN** a member marks Monday and presses the right arrow
- **THEN** Thursday is marked, and between the two the line is dashed at Monday's value
