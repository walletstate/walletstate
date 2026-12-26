## Context

`IncomeExpensesTrend` asks `GET /api/analytics/income-expenses` for a saved ledger filter and draws `Both`, `Expenses` or `Income`. The owner
asked for a card like the one of only income, but with net income: income minus expenses by subjects.

The answer has both sides of every step already. A subject filter counts a posting on an income or expense account only when that posting itself
has the subject (**Counted postings**), on both sides alike. Recorded payments of deposits and holdings put the subject on the income and on each withheld tax, so their net is right without new rules.

Gate 1 (specs, design, tasks) approved by the owner on 2026-12-26: a value of the existing card, the chosen subjects together.
Gate 2 (mockup) approved by the owner on 2026-12-26: `design/dashboard-net-income/`.

## Goals / Non-Goals

**Goals:** the net of chosen subjects per step, equal to the totals by subject of «Аналітика» for the same filter and currency; stored cards unchanged.

**Non-Goals:** a bar per subject; a filter «any subject»; a total above the chart; new endpoints; changes on «Аналітика».

## Decisions

**1. A value of «Показувати», not a new type.** The filter, period, step, currency and request are the same, and a member turns an existing card into the net without setting it up again.
Alternative: a type `NetIncomeTrend`; easier to find in the list, the same rules kept twice.

**2. The value is `Result`, in the app «Результат».** The glossary already calls income minus expenses «результат», and the card of sums, the readout and the tables use it. «Чистий дохід»
would be a second word for the same figure and reads wrong for a month below zero. The title of the card is the member's own.

**3. The chosen subjects together, one bar per step.** A month split by subject would need a new query, a limit of parts, and bars with parts on both sides of zero.
It can be added later without changing stored cards.

**4. Subjects come from the filter.** It has subjects and their folders; a folder covers what is added to it later. There is no «any subject»: a member ticks the top-level folders.
Without subjects in the filter the card is the result of everything the filter counts.

**5. A hint about categories.** A filter of only income categories leaves withheld taxes out, as they are on expense categories, so the result would equal the income. The editor says so when `show` is
`Result` and the chosen categories and category folders are all of one side. It is a hint, not an error: the card can be saved. The card itself names its categories as before.

**6. One colour, direction tells the sign.** Bars of the result use one series colour and go down from the zero line when negative; the readout and the table carry the sign, `+` or `−`. Green stays for positive amounts in text only.

**7. The readout has the result; the table has income, expenses and result** with their totals, so that a low month can be explained without another screen. The total of the period is the last row of the table, as in the other charts.

**8. Exact amounts.** The result is subtracted as decimals (`addAmounts`), and only the position of a bar is a number.

**9. What has no price** is listed for both sides, as with `Both`: the result lacks it either way.

**10. The link to «Аналітика»** keeps the filter, step and currency. The chart there shows pairs, and its readout and table show the same result. A separate view there would not add a figure.

**11. Empty.** The card says that there are no sums only when both sides of every step are zero; a month where they cancel out is a bar of no height with 0 in the readout.

## UI design

Pages in `design/dashboard-net-income/mockup/`, starting from `design/dashboard-chart-cards/`: `home-1600` (the card of a folder of subjects beside a card of income), `home-phone-dark`,
`editor-result-1600` with the hint, `editor-result-phone`, `states-1280` (a month below zero, all months below zero, a marked month, an unfinished one below zero, the table, what has no price, the narrowest card).
`tools/design/charts.py` and `components/chart-parts.html` get the bars of the result.

## Risks / Trade-offs

- [A cost recorded without the subject is not counted] → the same figures are on «Аналітика» by «Об'єкти», where «Без об'єкта» shows what has none.
- [A purchase of units is not an expense] → that is the ledger's rule: it is an exchange, and the card is not a cash flow.
- [Going back to an older version] → see Impact in the proposal; back up before upgrading.

## Migration Plan

None.
