# Групування аналітики й рахунки на дату

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-20 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-20-add-analytics-groupings` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/by-account-1600.html` | «Доходи й витрати» by account, this month: the switch between the summary and the tables, accounts in their folders, «Кілька рахунків» and «Без рахунку» after them |
| `mockup/by-subject-1280-dark.html` | The year by subject, dark: an archived subject with a sum only last year, «Без об'єкта» |
| `mockup/collapsed-1280.html` | By category as today, all folders collapsed: the sums by folder, and «Розгорнути все» |
| `mockup/by-account-phone.html` | By account on a phone |
| `mockup/accounts-date-1600.html` | «Рахунки» at the end of 30 November: the strip, the net worth of that day, an account archived since |
| `mockup/accounts-date-phone-dark.html` | The same on a phone, dark |
| `mockup/states-1280.html` | One card per state: no subjects, today, loading a date, failure of a date, no reporting currency. The titles name the state |

## Decisions shown in the mockups

- The switch stands right above what it changes; the chart and the summary above it are the same in every grouping.
- A note under the switch says whose a sum is; by category there is none.
- «Кілька рахунків», «Без рахунку» and «Без об'єкта» have no link, since «Операції» cannot show exactly them.
- The date is in the toolbar and not in the net worth card, which is hidden while a tag is chosen.
- A past date is told by a strip with its own words and icon, by the note of the net worth and by the date field, never by colour alone.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: the date on the account page (its field is there already), menus, hover and focus.
