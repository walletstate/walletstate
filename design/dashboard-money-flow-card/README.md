# Рух коштів

| | |
| --- | --- |
| Status | Approved by the owner on 2027-01-01 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2027-01-01-add-dashboard-money-flow-card` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with the new card (by folders, 5 rows of a kind, 8 × 6) next to «Витрати й доходи» and the ring of the same month |
| `mockup/home-phone.html`, `mockup/home-phone-dark.html` | The same dashboard on a phone: the drawing above the lists «Звідки» and «Куди» |
| `mockup/editor-1600.html`, `mockup/editor-phone.html` | A new card «Рух коштів»: grouping, rows, currency, what is not shown, and the preview without links |
| `mockup/states-1280.html`, `mockup/states-dark-1280.html` | One card per state: a marked row, more spent and invested than earned, a narrow card, an asset sold and a deposit returned, only money taken from a deposit, «Решта» and «Кілька активів», a refund above spending, a card narrowed by a subject, expenses only, a sum without a price, nothing to show, no currency. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- One bar in the middle is all the money of the period: no band joins an income to an expense, an asset or a deposit.
- A colour means a kind (income, spent, invested, deposits, the difference), never a row. Every kind has a heading with its key.
- Each row stands beside its node; a small node gets the height of its row, so names never overlap. The shorter side stands in the middle.
- Under 560 px of the card the rows go under the drawing; from 560 to 720 px the share is shown only for a marked row.
- The sums above the drawing are the legend too; «Інвестовано» and «На депозити» are left out when zero.
- The line under the drawing says what «Залишилось», «Із залишків» or «Різниця» is.

## Known gaps

- Sample data is made up.
- The card's loading and error states are not drawn: they stay as in the other cards with sums.
- A retired category («архів») is not drawn: it has the pill of «Топ категорій».
