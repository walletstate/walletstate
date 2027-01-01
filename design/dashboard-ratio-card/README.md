# Співвідношення

| | |
| --- | --- |
| Status | Approved by the owner on 2027-01-01 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2027-01-01-add-dashboard-ratio-card` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with three cards of the new type: expenses of income with the goal «не більше 80 %», mandatory expenses covered by net passive income with the goal «не менше 50 %», all expenses covered by it without a goal |
| `mockup/home-phone.html`, `mockup/home-phone-dark.html` | The same dashboard on a phone |
| `mockup/editor-1600.html`, `mockup/editor-phone.html` | A new card after the set «Покриття витрат доходом», narrowed to objects and categories: the sets, one period, the two sums, the goal, the currency and the preview without links |
| `mockup/states-1280.html`, `mockup/states-dark-1280.html` | One card per state: without a goal, each goal met and not met, above 100 %, a goal above 100 %, almost 100 %, net income below zero, nothing to divide by, the objects' own expenses left out, a sum without a price, no sums, a filter that no longer exists, no currency, a wide, a narrow and a low card. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- The percentage is the largest thing on the card; both sums stand under it with «від» before the second, so it is clear what is divided by what. A filter is a small line under the name of its sum.
- A goal is a mark on the meter and words with an icon («у межах цілі», «ще не досягнуто»); green and amber only repeat them. Without a goal the meter is blue and judges nothing.
- The meter is never cut off: beyond 100 % its end moves and 100 % gets a mark with a label.
- Without a percentage the meter is empty with «—», and a line says why.
- The name of a sum is the link to «Аналітика» with its filter.
- From 400 px of the card the sums stand beside the meter; under 220 px the drawing is left out and the percentage stays.
- A new card is 4 × 4.
- Each sum is a folding section of the editor whose head says what is chosen. Both are drawn open to show what they hold; in the app a new card opens the first one.

## Known gaps

- Sample data is made up.
- The card's loading and error states are not drawn: they stay as in the other cards with sums.
- «<1 %» and «>100 %» are not drawn: they look like «<100 %».
