# Виправлення після QA

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-17; «Розширена» changed to three lines by the owner's decision on 2026-12-17 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/fix-qa-visual-polish` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/lookup-1440.html` | Довідник: записи · 1440 · світла: the records table at the form page width, matcher, value and actions in fixed columns, the target takes the rest; «вище» points up and is disabled on the first record, «нижче» on the last |
| `mockup/lookup-phone.html` | Довідник: записи · 375 · світла: each record is a block (matcher and value, then the target, then the actions) |
| `mockup/period-1800.html` | Операції · 1800 · світла · фільтр у колонці: «Свій період» with «Від» filled and «До» empty, the fields stacked at the column's full width; the first day-card row hovered |
| `mockup/period-1280-sheet.html` | Операції · 1280 · світла · панель фільтрів: «Свій період» in the 360 px sheet, both fields side by side with whole dates |
| `mockup/advanced-1024.html` | Розширена · 1024 · світла: a reordered exchange edited as postings; each posting is a block: account, then subject, then asset (an ISIN fits) and amount |

## Decisions shown in the mockups

- The lookup page stays a form page (up to 760 px). Its table has fixed columns: matcher 8rem («Діапазон» fits), value 10rem (two range fields of four digits, also where the system draws each digit a whole pixel wide), actions 7.75rem (three icon buttons); the target takes the rest, and a name longer than that is cut with «…». Headers stay on one line. The selects keep 28 px for the arrow instead of 34 px, which leaves «Діапазон» 8 px of room in IBM Plex Sans, the UI font since 2026-12-22.
- A disabled icon button is dimmed (opacity 0.5) and gets no hover, as a disabled button.
- «Свій період»: each date field needs about 9.5rem (147 px measured) for a whole date and the calendar button. In the 272 px filter column the two fields stack; in the 360 px sheet they sit side by side.
- «Розширена» (changed after the first approval, owner's choice): the account takes the first line with remove at its end, the subject the whole second line, then the asset (10.5rem, a 12-character ISIN fits) and the amount. The same layout on the phone.
- A list card's first and last rows keep the card's rounded corners when hovered; a tree in a card is inset by 8 px, as `page-layouts/accounts` already draws it.

## Known gaps

- Sample data is made up.
- Not drawn (token rules shown on the component reference pages instead): the tree highlight in a card, the always-present scroll bar track, the version in the user menu, the analytics total row's baseline.
