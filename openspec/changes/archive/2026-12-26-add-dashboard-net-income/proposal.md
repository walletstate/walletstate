## Why

«Витрати й доходи в часі» draws income, expenses or both. What an object of accounting (a flat, a fund, a deposit) really brings is the
difference, and today it is only a column of the table and a figure of the readout.

## What Changes

- «Витрати й доходи в часі» gets a fourth value of «Показувати»: «Результат», one bar per step of income minus expenses, below zero when more went out.
- With subjects or their folders in the card's filter it is the net income of those subjects together, taxes and other costs recorded on them included.
- The editor says when the chosen categories leave income or expenses out of the result.
- The table of such a card has the income, the expenses and the result of each step.
- Stored cards and new ones stay as they are; the new value is chosen in the editor.
- In passing: the missing space between the two sentences of the notice that another member changed the dashboard.

Left out: bars split by subject, a filter «any subject», a total above the chart, a view of only the result on «Аналітика».

**UI (design + web):** bars of one series that may go below zero, the card and its editor.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: the value `Result` of the income and expenses chart card, how it is drawn and the hint in the editor
- `wallets-analytics`: bars of the result alone in **Charts**

## Impact

- **Modules:** `dashboards` only (one value of a setting); no other module's `api` is used in a new way
- **Data:** the browser reads `GET /api/analytics/income-expenses` as the card does now; no new endpoint and no new request
- **Isolation:** the setting is stored in the `dashboards` table, which is wallet-scoped with forced RLS; the ids of a card are still not trusted
- **No migration:** a new value in the existing `jsonb`. A version that has placeholders for unreadable cards shows one in place of such a card; 0.3.1 and earlier cannot open the wallet's dashboards while one is stored
- **Depends on:** nothing open
