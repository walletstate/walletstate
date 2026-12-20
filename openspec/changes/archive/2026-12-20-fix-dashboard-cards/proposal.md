## Why

Trying the dashboards on a wallet with many folders (2026-12-20) showed three defects: the card editor
leaves a tall empty space between the accounts' search field and the tree; «Баланси» names a folder only by its own
name, so the «Картки» of several banks read the same; and «Новий дашборд» opens with the focus on «Закрити», so
typing a name and pressing Enter closes the dialog.

## What Changes

- The search field of a tree in a form keeps its own height and takes the form's width.
- A line of «Баланси» names a folder inside another by its path, «Monobank › Картки», as other screens do.
- «Новий дашборд» opens with the focus in the name.

Not in this change: the initial focus of the other dialogs.

**UI (design + web):** existing screens only, no mockup: the first restores the approved layout, the other two change no layout.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: folder paths in «Баланси», the focus when naming a dashboard, the tree's search field in the card editor

## Impact

- **Module:** web and `design/` only; no server code, no contract, no migration
- **Isolation:** unchanged (no data access changes)
- **Design:** `design/tokens/components.css`
- **Web:** `features/home` (the balances card, the name dialog)
