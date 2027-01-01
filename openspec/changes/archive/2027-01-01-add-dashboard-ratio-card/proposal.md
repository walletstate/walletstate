## Why

The dashboard shows income, expenses and results as amounts. It does not answer how two of them relate: what part of the income is spent, or how much of the expenses, all or only the mandatory ones, the net passive income covers. Today that is worked
out by hand from two cards.

## What Changes

- A new card «Співвідношення»: a meter that shows one sum of a period as a percentage of another, with both sums beside it.
- Each sum has what it counts (income, expenses or the result) and its own ledger filter, and may have a name of its own, such as «Чистий пасивний дохід» or «Обов'язкові витрати». The period and the currency are common to both.
- Two ready sets in the editor: «Витрати від доходів» and «Покриття витрат доходом».
- An optional goal, «не більше» or «не менше» a percentage: it says which direction is good, is marked on the meter and told in words.
- For the coverage: the expenses of the income's own subjects can be left out of the second sum, because the net income already has them subtracted.
- No percentage where it would mislead: when the second sum is not above zero, or the first is below it, the card says so and shows the sums.

Left out, each possible later without changing stored cards: a comparison with the previous period; the percentage over time; the ready set «Заощаджено з доходів»; sums of net worth or of placed money.

**UI (design + web):** a meter as a new component of the design system, the card and its editor.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: the card type `Ratio`, its figures, its meter and its editor

## Impact

- **Modules:** `dashboards` only (one card type; it uses `wallets.api` for ids and the ledger filter, as now)
- **Data:** the browser reads `GET /api/analytics/categories` for each sum, or `GET /api/analytics/subjects` for the second when the own expenses are left out. Both exist; equal questions of several cards are asked once
- **Isolation:** the reads run in the wallet's context as now. The settings of the card are stored in the `dashboards` table, wallet-scoped with forced RLS; the ids of a card are not trusted
- **No migration:** nothing new is stored but a type in the existing `jsonb`. 0.4.0 and later without this change show a placeholder in place of such a card and keep its settings; 0.3.1 and earlier cannot open the wallet's dashboards while one is stored
- **MCP:** the card type in the description of the cards
- **Depends on:** nothing open
