## Why

Net worth says how much there is and «Баланси» where it lies, but no card shows what it consists of. Members want to see the
split by asset, and at the same time by what the assets belong to: their type, or the account they are on.

## What Changes

- **A new type of card, «Розподіл балансу»:** the value of the chosen accounts now, in one currency, as a pie chart with two rings. The inner ring
  is the group, the outer one splits each group into its assets.
- **Four groupings:** by asset type, by account, by folder of accounts, or assets alone (one ring).
- **A legend of two levels** with amounts and shares; small assets of a group and groups beyond the eighth are «Решта».
- **The sum in the middle equals «Чиста вартість»** of the same accounts, currency and prices. What is below zero is not a sector and is named under the rings.
- **The price choice** «Усі ціни» or «Ринкові ціни», with «За власними цінами» and «не враховано», as in «Чиста вартість».
- **The valuation** also returns the value of each asset on each account.

Left out: opening a group inside the card, the split at a past date or over time, target shares and rebalancing, the same chart outside dashboards.

**UI (design + web):** two related rings and a two-level legend in the design system, the card and its editor (`design/dashboard-allocation-card/`).

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-prices`: the valuation lists the assets of each account with their values
- `dashboards`: the card type `Allocation`, its rings and its settings in the editor

## Impact

- **Modules:** `wallets`, area `prices` (one more list in the answer of the valuation); `dashboards` (configuration of the new type). The browser reads the valuation;
  no module's `api` is used in a new way.
- **API:** `accounts[].assets` in `GET /api/valuation`; `Allocation` in the content of a card. No new endpoint or parameter.
- **Isolation:** no new table. The valuation reads postings and own prices in the wallet's transaction under forced RLS; market prices are global reference data. Ids in a card are not trusted.
- **MCP:** the descriptions of the valuation and of cards.
- **No migration.** A version without this type cannot read the dashboards of a wallet that has saved such a card, so going back needs the backup made before the upgrade.
