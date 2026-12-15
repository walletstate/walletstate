## Why

Imported and manual data drift from the bank; users need to state real balances and see discrepancies.

## What Changes

- Assertions `(account, asset, date, amount)`; discrepancy report; never blocks writes.

**UI (design + web):**
- Add an assertion from the account detail; discrepancy indicator and list.

## Capabilities

### New Capabilities
- `wallets-balance-assertions`: reconciliation of account balances with reality

### Modified Capabilities
- None

## Impact

- **Module:** `wallets`, area `entries`; UI in `design/` and `web/`
- **Depends on:** `add-entries`, `scaffold-web-foundation`
- Replaces the "opening balance as income" workaround together with the `Opening` account.

> Status: short proposal — to be reviewed, then expanded with specs, design and tasks before implementation.
