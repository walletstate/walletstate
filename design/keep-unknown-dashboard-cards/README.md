# Картка іншої версії

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-26 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/keep-unknown-dashboard-cards` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1280.html` | Two cards this version cannot show, one without a title and one with its own («Мої цілі»), beside cards that work |
| `mockup/edit-1280.html` | Edit mode: such a card has no grip and its menu has no «Налаштувати»; it is moved, resized and removed |
| `mockup/deleted-1280.html` | The notice when the dashboard was deleted meanwhile, with a sentence about the cards that cannot be saved again |
| `mockup/home-phone-dark.html` | The first page on a phone, dark |

## Decisions shown in the mockups

- The card keeps its place, size and title; without a title it is «Картка нового типу», or the name of its type when the page knows it.
- It has no button: reloading does not help, only an upgrade does. The state «Оновіть сторінку» stays for a page older than the server ([dashboards/states-1280](../dashboards/mockup/states-1280.html)).
- The sentence about the cards is in the notice only when the dashboard has such cards.

## Known gaps

- Sample data is made up.
- No new styles or components.
