# Дашборди

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-18 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-dashboards` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | «Головна» with three dashboards as tabs; «Огляд» with five cards of widths 6, 3, 3, 8 and 4 |
| `mockup/home-tablet.html` | The same dashboard on a tablet: narrow cards take half the row, wider ones the whole row |
| `mockup/home-phone-dark.html` | The same dashboard on a phone, dark: one column, cards as tall as their content |
| `mockup/empty-1280.html` | A wallet without dashboards |
| `mockup/create-1280.html` | The dialog of a new dashboard: only a name |
| `mockup/no-cards-1280.html` | A dashboard without cards |
| `mockup/menu-1280.html` | The menu of the open dashboard |
| `mockup/edit-1600.html` | Edit mode while a card is dragged (the dashed slot) and, to show it, the menu of another card |
| `mockup/edit-phone.html` | Edit mode on a phone: no dragging or resizing, the card menu moves cards |
| `mockup/editor-networth-1600.html` | The editor of a «Чиста вартість» card with two folders and two currencies, with the live preview |
| `mockup/editor-balances-phone.html` | The editor of a «Баланси» card on a phone: full screen, the preview first |
| `mockup/conflict-1280.html` | Saving after another member changed the dashboard |
| `mockup/states-1280.html` | One card per state: loading, failure, nothing chosen exists, no currency, unpriced only, empty, a type this page does not know. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- Dashboards are tabs under the page title; the first is the main one. Tabs that do not fit scroll, the menu stays.
- Edit mode takes the place of the tabs: the name, «Додати картку», «Скасувати», «Зберегти». On a phone a card is added by the tile after the last card.
- Cards flow: 12 columns on a wide page, halves on a tablet, one column on a phone. Rows are 84 px with a 16 px gap.
- The card of net worth is named «Чиста вартість», as on «Рахунки»; «капітал» is the Equity account in the glossary.
- The first currency of «Чиста вартість» is the main figure; a long sum shrinks with the card instead of being cut.
- A line of «Баланси» shows its value only when that adds something to the balances.
- What has no price is named under the sum with a link to price it.
- The editor names the selection rule under the tree: without a choice the card shows every account.

## Known gaps

- The card menu in the app also has «wider», «narrower», «taller» and «shorter», so a card is resized without a mouse; the mockup's menu shows only moving.
- Sample data is made up.
- Described in the spec and not drawn: the confirmations of deleting and of leaving with unsaved changes (as `patterns/destructive.html`), the dashboard deleted meanwhile (as the conflict, with «Зберегти як новий»), the currency list behind «Додати валюту» (a menu), dragging tabs.
- Styles are the `dash-` classes of `design/tokens/components.css`, with the reference page `design/components/dashboard-parts.html`.
