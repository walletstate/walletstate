# Топ категорій кільцем

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-23 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-dashboard-category-pie-card` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Топ категорій» as a ring by categories, by top-level folders with «Дім» marked, and a 4-column card with the ring above the list, among the existing cards |
| `mockup/home-phone-dark.html` | The first two rings on a phone, dark |
| `mockup/editor-pie-1600.html` | A new card with the setting «Вигляд»: «Список» or «Кругова діаграма»; the preview has no links |
| `mockup/editor-pie-phone.html` | The same editor on a phone |
| `mockup/states-1280.html` | One card per state: a marked slice, eight slices and the rest, refunds above spending, only refunds, each currency on its own, a sum without a price, a tiny slice, income, the ring above the list, the narrowest and the lowest card, a long sum, no expenses. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- The list is the legend: the colour, the name, the amount and the share of each slice, clockwise from the top. It has no bars.
- The total is in the middle, in place of the heading of the list. A marked slice puts its share and name there and dims the others.
- The ring stands beside the list from 400 px of card content, and above it on a narrower card. In the narrowest the amount is under the name.
- «Решта» is neutral; the eight colours go by rank, not by category.
- A new ring is 6 columns wide, a new list stays 4.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: loading, failure and the states of the filter, which are those of `design/dashboard-spending-cards/`.
- Styles are the `dash-ring` and `ring` classes of `design/tokens/components.css`, with the reference page `design/components/chart-parts.html`.
