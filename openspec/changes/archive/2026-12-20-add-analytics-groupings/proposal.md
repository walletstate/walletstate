## Why

«Аналітика» sums income and expenses only by category. Members also ask how much was paid from an account
and how much an apartment or a car cost, and what was on the accounts on a past date.

## What Changes

- **Totals by account:** income and expenses by the account the money came from or went to. Each sum belongs to
  exactly one row, so the rows add up to the totals by category; what cannot be given to one account has a row of its own.
- **Totals by subject:** the same by the subject of each line, with a row for lines without a subject.
- **«Аналітика»:** a switch «Категорії / Рахунки / Об'єкти» above the tables. Each grouping is shown in the wallet's own
  folders, so sums by folder are the folder rows; «Згорнути все» leaves only them.
- **«Рахунки» on a date:** a date above the tree shows the balances, the values and the net worth at the end of that day.
  The date is in the address and goes along to the account page and back.

**UI (design + web):** the switch and two more trees on «Аналітика»; the date and the sign of a past date on
«Рахунки» (`design/analytics-groupings/`).

Not in this change: groupings in dashboard cards; charts by group; splitting one sum between several accounts;
a date on «Категорії» and «Об'єкти».

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-analytics`: totals by account and by subject, the grouping on the screen
- `wallets-accounts`: the accounts screen on a date
- `wallets-entries`: the date of the account page in its address

## Impact

- **Module:** `wallets`, areas `analytics` (queries, endpoints) and `entries` (the grouped sums). Nothing new in `wallets.api`.
- **API:** new `GET /api/analytics/accounts` and `GET /api/analytics/subjects`. Existing answers do not change. The date
  uses `at` of `GET /api/balances` and `GET /api/valuation` as it is.
- **Isolation:** no new table and no migration; postings, accounts and subjects are read in the wallet's transaction
  under their forced RLS.
- **MCP:** two new read tools.
- **Compatibility:** links to «Аналітика», «Рахунки» and account pages, and saved dashboard cards, work as before.
- **Depends on:** `add-analytics-trends` (merged)
