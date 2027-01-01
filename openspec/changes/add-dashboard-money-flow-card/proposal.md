## Why

The dashboard shows how much came in and how much was spent, and what the spending consists of, in separate cards. None of them shows at once where the money of a period came from, what was spent, what was put into assets and on deposits, and what
was left. The money put into assets and on deposits is not shown anywhere: it is not an expense, so it is missing from every sum of a period.

## What Changes

- A new card «Рух коштів»: a flow diagram of a period. On the left the income, in the middle all the money of the period, on the right what was spent, what was invested in assets, what was put on deposits and what was left.
- Expenses go by top-level folders or categories, investments by the folders of assets or by assets, deposits by the folders of accounts or by accounts. An asset sold for more than was bought and a
  returned deposit stand on the left.
- The difference has its own place, so both sides always add up: «Залишилось» on the right or «Із залишків» on the left.
- A new read `GET /api/analytics/placements`: what was paid for each asset and received for it, and put on each deposit and taken from it, in a period, by what the entries say.
- The card takes the ledger filter, one currency, the grouping and the number of rows, and follows the common period and currency of the dashboard.
- On a narrow card and a phone the names and amounts stand under the drawing as two lists.

Left out, each possible later without changing stored cards: the wallet's accounts as a column of their own; folders and their categories as two columns; a comparison with the previous period; the diagram and the
placed money on «Аналітика».

**UI (design + web):** a flow diagram as a new component of the design system, the card and its editor.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-analytics`: what was put into assets and on deposits, and its totals
- `dashboards`: the card type `MoneyFlow`, its figures, its diagram and its editor

## Impact

- **Modules:** `wallets`, area analytics (one read, no new `api`), and `dashboards` (one card type; it uses `wallets.api` for ids and the ledger filter, as now)
- **Data:** the browser reads `GET /api/analytics/categories` and `GET /api/analytics/placements`, each shared with other cards of the same question
- **Isolation:** the new read runs in the wallet's context over `entries`, `postings` and the deposit terms, all wallet-scoped with forced RLS; the types of global assets are reference data read through the area of assets. The settings of the card are stored in the
  `dashboards` table, wallet-scoped with forced RLS; the ids of a card are not trusted
- **No migration:** nothing new is stored but a type in the existing `jsonb`. 0.4.0 and later without this change show a placeholder in place of such a card and keep its settings; 0.3.1 and earlier cannot open the wallet's dashboards while one is stored
- **MCP:** the read `getPlacementTotals` and the card type in the description of the cards
- **Depends on:** nothing open
