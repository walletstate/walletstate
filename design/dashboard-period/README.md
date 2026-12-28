# Спільний період дашборду

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-28 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-28-add-dashboard-period` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Огляд» with «Минулий місяць» chosen: four cards show November, «Чиста вартість у часі» keeps its own period, and «Чиста вартість» and «Найближчі виплати» have none |
| `mockup/home-default-1280.html` | The same dashboard with nothing chosen: every card has its own period |
| `mockup/period-open-1280.html` | The open window: period, step and currency |
| `mockup/home-usd-1280.html` | The last month with everything in dollars: also the chart with its own period, but not the entries and the payments |
| `mockup/home-phone-dark.html` | The dashboard on a phone, dark: the button is only an icon, highlighted because a period is chosen |
| `mockup/period-phone.html` | The choice on a phone as a sheet, with «Свій період» by weeks |
| `mockup/editor-1600.html` | The editor of a chart that keeps its own period and step |
| `mockup/states-1280.html` | Only a step chosen; long dates beside many tabs; a single dashboard; the choice with only a step, with three years and with a start after the end; only a currency; the window without charts and in a wallet with one currency; a step too small for a card; the narrowest card with its own period |

## Decisions shown in the mockups

- One button in the row of the tabs, before the menu, so the cards do not move down. The period, the step and the currency are chosen in its window.
- «Як у картках» is the first choice of all three. With a period chosen, the first choice of the step is «Автоматично».
- The button is highlighted when something is chosen and names it; the window then has «Скинути» and, beside each heading, the number of cards that choice changes.
- The currency changes every card with sums, also one with its own period. Entries and payments keep the currencies of their amounts.
- A card names its period as before; only a card that keeps its own gets the mark «власний період», and only while something is chosen.
- Each choice applies at once. «Готово» on the phone only closes the sheet.
- When the step of the dashboard is too small for a card, the card says so without «Налаштувати»: its own settings are not the reason.

## Known gaps

- Sample data is made up.
- The charts are pictures of a fixed size, so some leave a gap in the card; in the app they fill it.
- Described in the spec and not drawn: the dashboard without cards that follow (no button at all), the checkbox of a card without a step («Залишати власний період»).
- Styles are the `dash-view` classes of `design/tokens/components.css`, with the reference page `design/components/dashboard-parts.html`.
