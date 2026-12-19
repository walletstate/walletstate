# Картки витрат і доходів

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-19 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-dashboard-spending-cards` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with the new cards beside «Чиста вартість»: «Витрати й доходи» on 8 columns, «Топ категорій», a card narrowed to a trip with two assets, and a top by folders |
| `mockup/home-phone-dark.html` | The same dashboard on a phone, dark |
| `mockup/editor-income-1600.html` | A new card «Витрати й доходи»: the comparison and the filter panel beside the live preview |
| `mockup/editor-top-1600.html` | A new card «Топ категорій»: side, grouping, number of rows, and a filter by an account |
| `mockup/editor-top-phone.html` | The same editor on a phone: the preview first, the filter panel in the form |
| `mockup/states-1280.html` | One card per state: loading, failure, a part of the filter gone, no sums, no comparison, no previous period, refunds and a share below 1 %, two assets, the narrowest card. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- The period with its dates is always written on the card; what else narrows it is one line with the filter icon, two values and «ще N».
- The links «Аналітика» and «Операції» stand beside the period and wrap under it on a narrow card. A preview has none.
- «Витрати й доходи» is three rows on a narrow card and three columns from 460 px of its body; the compared sum and the neutral difference stand under each sum. Only a positive result is green.
- «Топ категорій» writes the share as a number; the bar repeats it. «Решта» has a grey bar and no link.
- Refunds above spending are named under the list, without a share; the total includes them.
- The filter panel is a part of the editor's form with its sections collapsed except the period; no second dialog opens.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: «Топ категорій» of income, two assets on a phone for it, a custom period in the editor (as in `design/entry-filters/`).
- Styles are the `dash-` classes of `design/tokens/components.css`, with the reference page `design/components/dashboard-parts.html`.
