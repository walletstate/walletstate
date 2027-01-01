## Context

The owner asked for a «meter chart» card: expenses as a percentage of income over a period, and how much of all or of chosen (mandatory) expenses the net passive income covers. `GET /api/analytics/categories` gives the income and the expenses of a filter; net
passive income is income minus expenses of chosen subjects, as «Результат» of «Витрати й доходи в часі».

Gate 1 (specs, design, tasks) approved by the owner on 2027-01-01.
Gate 2 (mockup, `design/dashboard-ratio-card/`): approved by the owner on 2027-01-01.

## Goals / Non-Goals

**Goals:** one card for both questions; clear what is divided by what; never a percentage that misleads.

**Non-Goals:** a comparison with the previous period; the percentage over time; more than two sums; other sums than income, expenses and result.

## Decisions

**1. Two sums, not a list of ready metrics.** `part` and `whole`, each with `show` and a `filter`. Both of the owner's questions are settings of it, and so is the next one. Alternative: a fixed type per question; «mandatory expenses» is a filter anyway.

**2. Ready sets fill the settings and are not stored.** «Витрати від доходів» is expenses of income; «Покриття витрат доходом» is the result of expenses. Choosing one sets both sums, the names and an empty title; filters are then narrowed by hand. Nothing in the stored card says which set it
came from, so the sets can change.

**3. `whole` is income or expenses,** never the result: a result is often near or below zero, where a percentage means nothing.

**4. One period for both, outside the filters.** It is stored as in `NetWorthTrend`; a period in a filter of a sum is refused, so that the two can never differ. The common period of the dashboard replaces it as in other cards.

**5. A new card covers «12 місяців».** Coupons and dividends come unevenly, and early in a month expenses come before the income; over a year both are evened out. Alternative: «Цей місяць», as in the cards of sums; it would show odd percentages for most of the month.

**6. A goal instead of a direction.** «Не більше 80 %» and «не менше 100 %» say at once what is good and where the limit is. Without a goal the meter is neutral and judges nothing. Alternative: a direction with two thresholds and three colours; harder to set up, and the colours carry the
meaning alone.

**7. The meter is never cut off.** It runs from 0 to the largest of 100 %, the value and the goal, with a mark at 100 % when it goes beyond. So 134 % is a full meter with 100 % at three quarters.

**8. Rounding never crosses a limit.** Whole percent, but a value that rounds to 100 % or to the goal without being equal is shown with «<» or «>»: 99.6 % is «<100 %». The goal is compared with the exact value.

**9. No percentage** when `whole` is zero or less, `part` is below zero, or a sum consists only of what has no price. The card shows the sums and says why. Zero of something is 0 %. A negative coverage («−12 %») reads as a mistake, while the loss itself is visible in the sum.

**10. The same money in both sums.** Net income of 8 200 after 1 800 of taxes against all expenses of 21 800 is 38 %, but those 1 800 are in the second sum too; of the other 20 000 it covers 41 %, and at full coverage the first way would never reach 100 %. `withoutPartSubjects` leaves the
expenses of the first sum's subjects out of the second. It is on in the ready set of the coverage, shown as a line with its amount, and can be turned off. It is offered only where it means this: a result by subjects against expenses not narrowed by subjects.

**11. That reading comes from the totals by subject.** With the setting, `whole` is read from `GET /api/analytics/subjects` with its own filter, and the rows of the chosen subjects (those of the chosen folders included) are taken out. Alternative: a third read with both filters merged; it
can go over the limit of 50 ids.

**12. Each sum links to «Аналітика»** with its filter and currency, where the same figure stands and leads on to the entries. «Операції» cannot be filtered to one side without listing every category. With `withoutPartSubjects` the analytics, which cannot exclude subjects, show the second sum with these expenses; the card's line with their amount is the difference.

**13. Names of the sums.** An optional name, else «Доходи», «Витрати» or «Результат», with what narrows the sum under it. A name is the only way to say «обов'язкові» when the filter is a list of categories.

**14. Own SVG:** two arcs and two marks in `ui/chart`, hidden from screen readers; the percentage, the sums and the goal are text.

## Contract

| Operation | New | Errors |
| --- | --- | --- |
| dashboards | `Ratio { part { show, filter, name? }, whole { show, filter, name? }, withoutPartSubjects?, goal? { kind, percent }, period?, from?, to?, currency?, ownPeriod? }` | `ValidationFailed` naming `cards[i].content.period`, `.part.filter.<field>`, `.part.name`, `.whole.filter.<field>`, `.whole.name`, `.goal.percent` |

## Backend

- `dashboards`: one case of `CardContent` and of `CardContentBody`, one validator. The filters go through the ledger filter without a period; a period in one is `conflicts` with `period`. No new query, no migration.

## Web

- The figures are a pure function of the two totals: the exact ratio by the decimal helpers, the text, the scale, the state of the goal, or the reason there is none.
- `followsPeriod`, `shownContent` and `hasCurrencySetting` learn the type; its period is at the top, as in `NetWorthTrend`.
- The editor holds a second filter. Each sum is a section with its own filter panel without the dimension of the period; the period has its own field.

## UI design

Pages in `design/dashboard-ratio-card/mockup/`, starting from `design/dashboard-money-flow-card/`: `home-1600` (both of the owner's examples among other cards), `home-phone`, `home-phone-dark`, `editor-1600`, `editor-phone`, `states-1280` (goal met and not met, above 100 %, below zero,
no second sum, no sums, what has no price, own expenses left out, no currency, small cards), `states-dark-1280`.

A new card is 4 × 4: with names, filters and a goal it needs four rows. New: the meter in `design/components/`. Glossary: «співвідношення», «ціль», «покриття».

## Risks / Trade-offs

- [Two filters make a long editor] → the sections are folded to a line with what is chosen; the ready sets need at most one choice, the subjects of the income.
- [Unsorted entries are in neither sum] → said in the editor; «Нерозібране» shows the queue.
- [A common period of «Цей місяць» gives odd percentages early in the month] → the card names its dates; `ownPeriod` keeps the year.
- [The second sum differs from «Витрати» beside it when own expenses are left out] → the line with their amount.
- [Rollback] → a placeholder from 0.4.0 on; for 0.3.1 and earlier a backup is needed.

## Migration Plan

None: the cards are `jsonb`, and nothing else is stored.
