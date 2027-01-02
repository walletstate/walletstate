# Незалежна прокрутка фільтра

| | |
| --- | --- |
| Status | Approved by the owner on 2027-01-02 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2027-01-02-fix-entries-filter-scroll` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/entries-2000.html` | «Операції» with a long tree and a long list: each scrolls on its own |
| `mockup/entries-1600-dark.html` | A filter that leaves one entry, beside a long column, in the dark theme: only the column scrolls |
| `mockup/analytics-1600.html` | «Аналітика»: the tabs above the column; its lower edge is in the window before and after the page is scrolled |

## Decisions shown in the mockups

- The pages really scroll: turn the wheel over the column and over the list.
- The column is as high as the window under the top bar without the margins of the page, and stays in place.
- «Фільтри» and «Скинути» stay at the top of the column while its sections scroll under them.
- The scroll bar of the column lies against its border, thin and pale, clearer while the pointer is over the column; it runs beside the sections only, from under the
  head to the rounded corner.
- The list keeps the scroll bar at the edge of the window; the toolbar and the active filters scroll with it.
- On «Аналітика» the column first moves up by the height of the tabs, then stays.

## Known gaps

- Sample data is made up.
- Mockups have no scripts: a click on a checkbox does not filter, and the return to the start of the list is not shown.
- «Чиста вартість» and the market prices have the same column and are not drawn; tablet and phone are as before.
