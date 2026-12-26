# Результат у часі

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-26 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-26-add-dashboard-net-income` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with two cards of the type «Витрати й доходи в часі» for one folder of subjects: only income, and the result (September, below zero, is marked) |
| `mockup/home-phone-dark.html` | The same two cards on a phone, dark |
| `mockup/editor-result-1600.html` | A new card with «Показувати» set to «Результат» and only an income category in the filter: the note says that expenses are not counted |
| `mockup/editor-result-phone.html` | The editor on a phone with a folder of subjects chosen: no note, the four choices of «Показувати» in two rows |
| `mockup/states-1280.html` | One card per state: nothing marked, a marked month below zero, every month below zero, a marked unfinished month with a part uncounted, the table, an unfinished month below zero, the narrowest card, no sums. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- «Результат» is the fourth choice of «Показувати» in the existing card, not a new type.
- One bar per step: income minus expenses of all the chosen subjects together.
- The result has one colour, that of the net worth line. A negative one goes below the zero line and has a minus in the readout; the colour does not change.
- Only a positive result is green in the readout and the table, as everywhere.
- The table shows income, expenses and the result, with totals.
- The note in the editor is a hint, not an error: the card can be saved.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: the note for only expense categories (the same with the sides swapped).
- Loading, failure, no currency and the other states common to chart cards are in `design/dashboard-chart-cards/`.
- Styles are the `is-result` series of `design/tokens/components.css`, with the reference page `design/components/chart-parts.html`.
