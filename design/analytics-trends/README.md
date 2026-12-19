# Аналітика в часі

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-19 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-20-add-analytics-trends` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/income-1600.html` | «Доходи й витрати», this month by days with the filter column: currency beside the comparison, chart, summary, tables. 5 December is marked; a sum without a price has a line of its own |
| `mockup/income-1280-dark.html` | A year by months, dark, without the filter column; the unfinished December is marked |
| `mockup/income-own-1280.html` | «Кожна окремо»: each asset on its own as before, and in place of the chart the offer to choose a currency |
| `mockup/income-phone.html` | The same month on a phone |
| `mockup/networth-1600.html` | «Чиста вартість», this year by months: the last value, its change since the opening one, the filter with only the period and the accounts |
| `mockup/networth-phone-dark.html` | The same on a phone, dark, with the end of June marked |
| `mockup/states-1280.html` | One card per state: loading, failure, no reporting currency, no sums, no entries yet, chosen accounts gone, nothing marked with refunds above the spending, debts above the assets. The titles name the state |
| `mockup/table-1280.html` | The year by months as a table |

## Decisions shown in the mockups

- Income is blue and expenses orange: told apart under colour blindness, and not the green and red that mean good and bad here.
- The readout is a row above the chart, not a floating box: it covers nothing on a phone and is where the legend was.
- An unfinished step is an outline, with «неповний» in the readout and in the table.
- The axis of net worth does not start at zero when every value is far from it; bars always do.
- The start of the net worth line is the value before the period.
- On a narrow chart the labels of some steps are left out, never that of the marked one.
- A currency is converted at the prices of each day, and the screen says so under the dates.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: hover and focus, a retry of the whole screen (the shared states), own dates of the comparison (`design/analytics/`).
- The phone pages show one currency; «Кожна окремо» there looks as in `design/analytics/`.
- The filter sheet of «Чиста вартість» is the known one with only the period and the accounts.
- Styles are the `chart-` classes of `design/tokens/components.css`, with the reference page `design/components/chart-parts.html`.
