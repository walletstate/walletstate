# Картки з графіками

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-20 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-20-add-dashboard-chart-cards` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with «Чиста вартість у часі» and «Витрати й доходи в часі» (November is marked), a chart of only the expenses of one category, among the existing cards |
| `mockup/home-phone-dark.html` | The same dashboard on a phone, dark |
| `mockup/editor-networth-1600.html` | A new card «Чиста вартість у часі»: step, currency, the period «12 місяців» and the accounts |
| `mockup/editor-flows-1600.html` | A new card «Витрати й доходи в часі»: what to show, step, currency and the whole filter |
| `mockup/editor-flows-phone.html` | The same editor on a phone: the preview first |
| `mockup/editor-top-1600.html` | «Топ категорій» with its new setting «Валюта»; the list ends with «Кожна окремо» |
| `mockup/sums-1280.html` | The cards of sums in one currency with what is not counted, and one with each asset on its own, as before |
| `mockup/states-1280.html` | One card per state: loading, failure, no currency, the currency gone, the step too small, the accounts gone, nothing yet, not started, no expenses, a marked point with a part uncounted, an unfinished month, the table, only income, the narrowest cards, a tall one and one too low. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- The plot takes the height the card leaves it: at least 140 px, then the card scrolls; on a phone it is 200 px.
- The readout has one line on a wide card, two on a narrower and three on the narrowest for both sides, and keeps its height when nothing is marked, so the chart does not jump under the pointer.
- The result of a step is in the readout only on a wide card; the table has it always.
- «Показати таблицею» is an icon in a card.
- What has no price is named for the last point. A marked point that lacks something has the mark «не все враховано».
- A chart of one side keeps the colour of its side.
- The type of a chart stands next to the type whose figures it draws.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: edit mode with charts (as in `design/dashboards/`), the result column of the table, the list of currencies opened.
- Styles are the `dash-chart` classes of `design/tokens/components.css`, with the reference page `design/components/chart-parts.html`.
