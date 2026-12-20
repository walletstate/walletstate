## MODIFIED Requirements

### Requirement: Comparison period
The query SHALL take an optional comparison: `compare=previous`, or `compareFrom` and `compareTo`
(dates `YYYY-MM-DD` with a four-digit year, both inclusive, given together, `compareFrom` ≤
`compareTo`, not with `compare`). Invalid parameters SHALL be reported together with those of the
ledger filter as `ValidationFailed` (400), each naming its parameter. The compared sums use the same
filter with the compared period in place of its own, in the wallet's zone.

`previous` SHALL be:

| Period | Previous |
| --- | --- |
| `today` | yesterday |
| `this-week` | the same weekdays of the week before |
| `this-month`, `this-year` | the same days of the month or year before, from its first day; a day that month lacks is its last day |
| `last-12-months` | the same days a year before; a day that month lacks is its last day |
| `last-month`, `last-year` | the month or year before it |
| `last-30-days` | the 30 days before them |
| `from`–`to` of whole calendar months | as many whole months before them |
| any other `from`–`to` | as many days right before them |

With no period, or a range with an open end, there is no previous period: `compare=previous` SHALL
return `compared` null, not an error.

#### Scenario: This month against the same days of the last one
- **GIVEN** it is 2026-12-13 in the wallet's zone
- **WHEN** a member reads the totals with `period=this-month&compare=previous`
- **THEN** `period` is 2026-12-01 – 2026-12-13 and `compared` 2026-11-01 – 2026-11-13

#### Scenario: Shorter previous month
- **GIVEN** it is 2026-03-31
- **WHEN** a member reads the totals with `period=this-month&compare=previous`
- **THEN** `compared` is 2026-02-01 – 2026-02-28

#### Scenario: Whole months and other ranges
- **WHEN** a member compares `from=2026-10-01&to=2026-11-30` and `from=2026-11-10&to=2026-11-19` with the previous period
- **THEN** `compared` is 2026-08-01 – 2026-09-30 and 2026-10-31 – 2026-11-09

#### Scenario: Category only in the compared period
- **GIVEN** «Подарунки» has 900 UAH in November and nothing in December
- **WHEN** a member reads December compared with November
- **THEN** the row Подарунки has `amount` 0 and `comparedAmount` 900

#### Scenario: Invalid comparison
- **WHEN** a member reads the totals with `compare=previous&compareFrom=2026-11-01` and `amountMin=-5`
- **THEN** the response is `400` with `ValidationFailed` naming `compareFrom`, `compareTo` and `amountMin`

#### Scenario: Last 12 months against the year before
- **GIVEN** it is 2026-12-13
- **WHEN** a member reads the totals with `period=last-12-months&compare=previous`
- **THEN** `period` is 2026-01-01 – 2026-12-13 and `compared` 2025-01-01 – 2025-12-13

### Requirement: Charts
Charts SHALL be components of the design system, usable by any screen, in two forms: bars (income and
expenses in pairs, or one of them alone) and a line with its area (a value over time). Each SHALL:
- draw its values on an axis with round amounts that all read differently, zero included for bars, and dates of the step under it;
- mark a point with `complete` false apart from the others, not by colour alone;
- show the dates and exact amounts of a point on hover, tap, and the arrow keys, `Home` and `End` when focused,
  and read them out to screen readers;
- have a legend when it has more than one series, and tell the series apart not by colour alone;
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
