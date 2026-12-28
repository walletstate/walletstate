# Діаграма поруч зі списком

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-28 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-28-fix-dashboard-rings-scroll` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Розподіл балансу» on two rings and «Топ категорій» as a ring, on the left as they open (the lists really scroll in the page), on the right with the rows moved to the end |
| `mockup/home-1600-dark.html` | The same in the dark theme |
| `mockup/states-1280.html` | Cards of three rows with a smaller diagram; two assets, at the start and at the second one; unchanged: a card of two rows and one with the rows under the diagram |
| `mockup/home-phone-dark.html` | A phone, unchanged: cards as tall as their content |

## Decisions shown in the mockups

- The head of the card and the diagram keep their place, the rows scroll; the scroll bar is at the right edge of the card.
- In a low card the diagram is smaller, so that it is seen whole.
- Notes about the rows («Нижче нуля», «Усі сектори», «Не враховано») stand under the rows, in their column.
- One ring stands at the top of its rows instead of the middle of them.
- With several assets the heading with the total stays with its rings until the next asset comes.
- Rows under the diagram, cards of one or two rows of the grid, and phones are as before.

## Known gaps

- Sample data is made up.
- Mockups have no scripts, so the cards «Прокручено …» only draw the rows moved; their scroll bars are not at the end.
