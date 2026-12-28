## Context

| Card | Period today | Step today |
| --- | --- | --- |
| «Витрати й доходи», «Топ категорій» | required, in the filter | – |
| «Витрати й доходи в часі» | required, in the filter | optional |
| «Чиста вартість у часі» | required, its own fields | optional |
| «Операції» | optional; none means all dates | – |
| «Чиста вартість», «Баланси», «Розподіл балансу» | none: the state now | – |
| «Нерозібране», «Найближчі виплати» | none: the queue; days ahead | – |

A period is one of the eight presets of the ledger filter or dates; a step is `day`, `week`, `month`, `quarter`, `year` or none, when the server picks it. The server
refuses a series of more than 400 points.

The seven cards with sums have a currency: optional in all but «Чиста вартість», which takes up to three. «Операції», «Нерозібране» and «Найближчі виплати» have none.

The owner asked for a common selector of the period and the step on a dashboard (a tab), and at gate 2 also of the currency.

Gate 1 (specs, design, tasks) approved by the owner on 2026-12-28. Gate 2 (`design/dashboard-period/`, the button beside the tabs, the common currency) approved on 2026-12-28.

## Goals / Non-Goals

**Goals:** one choice for all cards of a tab; nothing changes until a member chooses; it is always visible which period a card shows.

**Non-Goals:** a period saved with the dashboard; arrows to the previous and the next period; common accounts; carrying the choice to another tab.

## Decisions

**1. A view in the address, not a setting of the dashboard.** `/home/{id}?period=last-month&step=week`, with the names and rules of `/analytics`. Dashboards are shared: a stored choice would change the screen of every
member and take the dashboard's version each time somebody looks at another month. The address survives a reload, works with Back and can be sent to another member. The default of a dashboard already exists: it is
the periods of its cards. Alternative: a saved default period of the dashboard. It needs a column, a rule of precedence over the cards and an edit control; it can be added later on top of this.

**2. Starts as «Як у картках».** Without a choice nothing differs from today, for stored and new dashboards.

**3. A card follows when it has a period of its own.** The rule needs no list for the member to learn. «Операції» of all dates stays the latest entries: the card was set up without a period on purpose. Cards of the state now cannot follow: their endpoints have no date.

**4. A card can keep its own: `ownPeriod`.** A chart of 12 months beside the sums of a month is a usual dashboard, and with «Минулий місяць» it would lose its sense. The setting covers the period and the step together. Off by default, stored cards
included. Alternative: no exceptions, without any server change; then such a dashboard cannot use the selector.

**5. The step.** With a common period and no common step a chart takes «Автоматично», not its saved step: a step of months was chosen for a year and gives one bar for a month. With a common step and no common period
the charts keep their periods. So the first option reads «Як у картках» without a common period and «Автоматично» with one.

**6. Combinations.** The selector offers the steps that give at most 400 points for the common period, by the rule «Аналітика» and the editor use. When a new period does not allow the chosen step, the step returns to «Автоматично». Without a common period, or with one
open at an end, all steps are offered, and a chart with too many points says that the step of the dashboard is too small for its period.

**7. What shows which cards follow.** A card already names its period with the dates, and names the common one when it follows. While a choice is made, the button is highlighted and names it, its window says «4 з 7 карток», and a card with `ownPeriod` has the mark «власний період». Cards without a period get no mark:
they say nothing about a period today either.

**8. Shown only when it does something.** The period needs a card that follows, the step a chart that follows, the currency a card with a currency and a second currency in the wallet. With none of them there is no button.

**9. Edit mode shows the cards as they are stored.** The selector is hidden and comes back with its choice after saving or cancelling. The editor and its preview always use the card's own period, so a view is never saved by accident.

**10. The currency applies to every card that has one, also with `ownPeriod`.** «Everything in dollars» with one chart left in hryvnias would not compare. `ownPeriod` says only what its name does. «Чиста вартість» shows just the chosen currency. Amounts of entries and payments stay as recorded:
they are not sums. The name in the address is `in`, as in «Аналітика». No server change: every query already takes the currency.

**11. A number for each choice.** The period may apply to 4 of 7 cards and the currency to 5, so one number for all would be wrong; each heading in the window has its own.

## Contract

| Operation | New | Errors |
| --- | --- | --- |
| dashboards | `ownPeriod`: optional boolean of `IncomeExpenses`, `TopCategories`, `Entries`, `NetWorthTrend`, `IncomeExpensesTrend` | none new |

The common period is not in the API: over MCP an assistant reads analytics with the period it needs. The description of the cards for MCP explains `ownPeriod`.

## Backend

One optional field in five types of content, in the body and the domain; no rule, no query, no migration.

## Web

- A pure function gives the card to show from the stored card and the choice: it replaces the period, the step and the currency in the content. The needs, the figures, the head and the links are then computed as now, so they
  cannot disagree. Cards with the same question share a request, as now.
- The slots of the grid keep the stored cards, so setting up a card from the view opens its own settings.
- A route service in `features/home` reads and writes `period`, `from`, `to`, `step` and `in`, with the parsers of `core/ledger-filter` and `core/analytics/view-address`; an invalid value is dropped from the address.
- The address of the shown dashboard keeps the choice when the dashboard is moved; opening another tab starts without one.

## UI design

Pages in `design/dashboard-period/mockup/`, starting from `design/dashboards/` and `design/dashboard-chart-cards/`: `home-1600` (a choice made, one card with its own period), `home-default-1280` («Як у картках»), `period-open-1280` (the open choice with
«Свій період»), `home-phone-dark`, `period-phone`, `editor-1600` (the checkbox), `states-1280` (step too small, no period cards, a long range).

- `home-usd-1280`: the last month with everything in dollars (added at gate 2).
- One button in the row of the tabs, before the menu (the owner's choice at gate 2: no new row above the cards). It reads «Як у картках», «Минулий місяць», «Минулий місяць · Тижні · USD», «Крок: квартали» or «Валюта: USD». The tabs scroll in what is left.
- The button opens one window with the period, the step and the currency, the number of cards of each, and «Скинути»: a popover, and on a phone a sheet like the filters. Every choice applies at once.
- Phone: only the icon of the button, highlighted while something is chosen; the cards name the period.

## Risks / Trade-offs

- [The choice is gone after opening «Головна» from the menu] → the periods of the cards are the lasting default; a saved default can come later.
- [Many cards ask again at once] → the same requests as opening the dashboard; equal questions share one.
- [Income and expenses with «Попередній період» under an open range] → the card already says that there is no previous period.
- [An older version] → 0.4.0 has no selector, reads such cards as usual and ignores `ownPeriod`; saving the dashboard there drops the setting, and the card follows the selector after the next update. The address
  parameters are ignored.

## Migration Plan

None: the cards are `jsonb`.
