## Why

Every card of a dashboard has its own period, and every chart its own step. To look at last month, or at a whole year by quarters, a member has
to change each card in edit mode, and for everybody. A dashboard needs one choice of the period and the step for all its cards at once.

## What Changes

- «Головна» gets one button beside the tabs with a common period, step and currency of the open dashboard. It starts as «Як у картках»:
  every card shows its own, as today.
- A chosen period replaces that of every card that has one; a chosen step replaces that of every chart. The links of the cards follow.
- A chosen currency replaces that of every card with sums; amounts of entries and payments stay in their own.
- The choice is a view of the member who looks: it is kept in the address of the tab, and is neither saved nor seen by others.
- A card can keep its own period and step: a new optional setting, off in stored and in new cards.
- While a choice is made, the screen says how many cards it applies to, and a card that keeps its own period is marked.

Left out: a period saved with the dashboard, arrows to the previous and the next period, common accounts, carrying the choice to another tab.

**UI (design + web):** the selector on the wide and the phone layout, the mark of a card with its own period, one checkbox in the card editor.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: the common period, step and currency of a dashboard, the setting `ownPeriod` of the types with a period

## Impact

- **Modules:** `dashboards` (one optional setting); `wallets` is read through its existing endpoints
- **Data:** no new endpoint; the browser asks the analytics and entries endpoints the same questions with another period and step
- **Isolation:** the setting is in the `dashboards` table, wallet-scoped with forced RLS; the address holds a period, a step and the id of a currency, which is used only when the wallet offers it
- **No migration:** an optional setting in the existing `jsonb`
- **Depends on:** nothing open
