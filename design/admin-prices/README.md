# Ринкові ціни

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-16 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-admin-prices-list` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/list-1600.html` | «Адміністрування → Ринкові ціни» with filters set: the filter column (date range, «З активів» USD and EUR, «В активи» UAH), the active-filter chips with «Скинути все», the table (date and time, the pair with icons and names, the value «1 $ = 41,6402 ₴», a row menu) and «Показати ще» |
| `mockup/list-phone-dark.html` | The page on a phone, dark, no filters: «Фільтри» and «Додати» in the toolbar, a row per price (pair, date, value, menu) |
| `mockup/filters-phone.html` | The filter sheet on a phone with the same filters as the wide page and «Показати ціни» |
| `mockup/empty-1600.html` | No market prices yet: «Ринкових цін ще немає» with «Додати ціну» |
| `mockup/no-results-1600.html` | The filters match nothing: «Немає цін за цими фільтрами» with «Скинути фільтри» |
| `mockup/add-dialog-1600.html` | «Додати ціну»: the price dialog with the «Актив» step on top (active global assets), then the usual other asset, direction, date and value |

## Decisions shown in the mockups

- The admin side bar gets «Ринкові ціни» right after «Глобальні активи».
- The filters use the ledger filter's column and sheet (`.has-filter-column`, `.filter-panel`, `.filter-sheet`): from a
  1176 px page the column sits at the start, below that «Фільтри» opens the sheet. Sections: «Дата» («Дата з», «Дата
  по»), «З активів» and «В активи», each a searchable check list of global assets grouped by type, archived ones last
  and marked «архів» (the sample has none). The section «В активи» starts closed when nothing is picked in it.
- Chips: «Дата: 01.12.2026 – 07.12.2026» (one chip for the range, or «з …» / «по …» when one side is empty) and one
  chip per picked asset.
- The pair links each side to its global asset page. The value is written from the base: «1 € = 48,5120 ₴».
- Row actions are in the row menu: «Змінити» and «Видалити», as on the price card of the global asset page (the dialogs of the global asset page).
- Times are in the zone the admin pages already use (the current wallet's zone, else the browser's).

## Known gaps

- Sample data is made up.
- Not drawn: the loading skeleton and the load error (the standard ones from `components/states.html` and
  `patterns/`), the row menu, the edit dialog (the price dialog of the global asset page with the row's base as the
  asset) and the delete confirmation (the standard destructive pattern).
