# Витрати на двох кільцях

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-27 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-28-add-dashboard-category-rings` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with the new card (5 folders and categories outside them, 6 × 5) next to the existing ring «За папками» of the same month |
| `mockup/home-phone-dark.html` | The same dashboard on a phone, dark: the rings above the list |
| `mockup/editor-1600.html` | A new card «Топ категорій» as a ring with «Групувати» set to «За папками й категоріями», its hints and the preview without links |
| `mockup/editor-phone.html` | The editor on a phone |
| `mockup/states-1280.html` | One card per state: a marked folder, a marked category, eight folders with «Решта» on both levels, refunds larger than the spending of a category, a sum without a price, every asset on its own, one folder in the filter, income, only refunds, the list under the rings, the narrowest card, a card too low, the whole width. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- «За папками й категоріями» is the third choice of «Групувати» in the existing card, not a new type; it is offered only with «Кругова діаграма».
- «Групувати» is a select in this card, as in «Розподіл балансу»: three labels do not fit a segmented control on a phone.
- The inner ring shows folders, the outer one their categories, in shades of the folder's colour. No new component or colour: the rings and the list are those of «Розподіл балансу».
- A category outside folders is one sector on both rings and one row.
- A folder with one category in sight is one row that names both.
- «Скільки рядків» counts folders; a folder shows up to 5 categories of at least 2 % of the whole, the others are its «Решта».
- Shares on both levels are of all sectors together. A category below zero is no sector: it is named under the rings with the sum of the sectors.
- The exact total is above the rings, the short one in the middle; a marked sector shows its share there.

## Known gaps

- Sample data is made up.
- The list of card types in the editor is from an earlier mockup and has no «Розподіл балансу».
- A retired category («архів»), and the card's loading, error and empty states are not drawn: they stay as in [dashboard-category-pie-card](../dashboard-category-pie-card/README.md).
