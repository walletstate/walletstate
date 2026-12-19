# Картки операцій та подій

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-19 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-19-add-dashboard-activity-cards` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with «Операції», «Найближчі виплати» and «Нерозібране» among the existing cards |
| `mockup/home-phone-dark.html` | The same dashboard on a phone, dark |
| `mockup/editor-entries-1600.html` | A new card «Операції»: the number of rows and the filter panel, with no period chosen |
| `mockup/editor-payments-1600.html` | A new card «Найближчі виплати»: the days ahead, the number of rows and the tree of deposits and holdings |
| `mockup/editor-payments-phone.html` | The same editor on a phone: the preview first |
| `mockup/states-1280.html` | One card per state: loading, failure, a part of the filter gone, no entries for the filter, an empty wallet, everything sorted, nothing soon, no instruments, the chosen gone, more than the limit, an unknown amount, a narrowed filter, and each card at the narrowest width. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- A row has two lines: the name with its amount, and under it what it is and when. On the narrowest card the amount goes under them and the icon of an entry is left out.
- The amounts of entries have the signs and colours of «Операції».
- «До запису» and «Попереду» are headings inside the card; the first has the number of everything due. A due date says how long ago it was, in a neutral tone.
- A forecast is marked with the word «прогноз» under the amount.
- The end of a deposit's term has no amount.
- «Операції» without a period says «За весь час».
- «Нерозібране» has no settings in the editor besides the title and the size.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: the editor of «Нерозібране», and values of a filter that no longer exist (as in the editor of the spending cards).
- The icon of «Найближчі виплати» (a calendar) is new to the app's icon set.
- Styles are the `dash-` classes of `design/tokens/components.css`, with the reference page `design/components/dashboard-parts.html`.
