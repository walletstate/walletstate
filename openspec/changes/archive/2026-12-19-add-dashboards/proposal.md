## Why

«Головна» is a placeholder. Members want to open the app on the figures they follow, and to
choose those figures themselves, as on a Grafana or Home Assistant dashboard, instead of a
fixed report.

## What Changes

- A new server module `dashboards` that stores a wallet's dashboards: a name, a position and an
  ordered list of cards, each with a type, its settings, an optional title and a size. Create, list, change,
  move and delete. A dashboard is saved as a whole and carries a version, so one member never
  silently overwrites another's change.
- «Головна» (`/home`) shows the wallet's dashboards as tabs; the first one is the main dashboard.
  With no dashboards it offers to create the first.
- A grid of cards that flows: cards have an order, a width and a height, and the grid places
  them and reflows on a tablet and a phone.
- An edit mode with «Зберегти» and «Скасувати»: add, set up, move, resize and remove cards, rename the
  dashboard. Everything also works from the keyboard.
- A card editor: the type, its filters, title and size, with a live preview.
- The first two card types: **«Чиста вартість»** (net worth in one to three currencies, of the whole
  wallet or of chosen accounts and folders) and **«Баланси»** (a line per chosen account or folder, with an
  optional value in one currency).

Cards read their data in the browser through the existing wallet endpoints; the module stores
configuration only. The wording of constitution §XI and of the architecture docs is made
precise accordingly.

**UI (design + web):** «Головна» with tabs, the grid, edit mode, the card editor, and the empty,
loading and error states on wide, tablet and phone layouts (`design/dashboards/`).

Not in this change, each with a proposal of its own: spending and income cards
(`add-dashboard-spending-cards`), cards of entries and upcoming events
(`add-dashboard-activity-cards`), trends (`add-analytics-trends`) and the cards with charts
(`add-dashboard-chart-cards`). Dashboard-wide
variables and a common time range wait until cards with periods exist.

## Capabilities

### New Capabilities
- `dashboards`: saved dashboards of a wallet, their cards and the «Головна» screen that shows and edits them

### Modified Capabilities
- None

## Impact

- **Module:** `dashboards` (new; its own table and migration folder). It uses only ids from `wallets.api`
  (`AccountId`, `AssetId`, and `FolderId`, which moves there from the folders area). `wallets` gets no new endpoint.
- **Isolation:** one wallet-scoped table, `dashboards`, with the standard forced RLS policy. Any
  member of the wallet may read and change its dashboards. Card data is read by the caller's own
  wallet requests, so a dashboard never shows more than the member could read anyway.
- **Contract:** five wallet operations; they also become MCP tools, so an assistant can build a dashboard.
- **Web:** the route `/home`; reuses `ws-check-tree`, `ws-amount`, `ws-dialog` and CDK drag and drop
  (already a dependency). No grid library.
- **Docs:** constitution §XI (clarification, 3.0.4), `domain-model.md`, `monorepo-structure.md`.
