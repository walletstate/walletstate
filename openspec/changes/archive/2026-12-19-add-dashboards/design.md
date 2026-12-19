## Context

`/home` shows the placeholder page. `GET /api/valuation?in=` already values every account in any
asset, `GET /api/balances` gives balances per account and asset, and the web has the accounts
tree, the check tree of the ledger filter and folder sums on «Рахунки». The server has no
`dashboards` module; the constitution, `domain-model.md` and `monorepo-structure.md` reserve it
and say that it queries through `wallets.api`.

Decided by the owner before this design (2026-12-18): dashboards are shared by the wallet; they are tabs
of «Головна», the first being the main one; cards flow as in Home Assistant; edit mode has
«Зберегти» / «Скасувати»; a wallet without dashboards shows an empty state with a button; the
browser runs the cards' queries. Gate 1 (specs, design, tasks) approved by the owner on 2026-12-18.
Gate 2 (`design/dashboards/`) approved the same day, with the card of net worth named «Чиста вартість»
(«капітал» is the Equity account in the glossary) and a line's value hidden when it repeats the balance.

## Goals / Non-Goals

**Goals:** the whole path with two card types; a card model that takes new types without a
migration; editing that works by mouse, touch and keyboard.

**Non-Goals:** cards with periods, charts, variables, a common time range; personal dashboards
and permissions per dashboard; free placement with gaps; history or undo of saved dashboards;
copying or exporting a dashboard.

## Decisions

**1. The module stores configuration; the browser queries.** A card's data comes from the
endpoints «Рахунки» already uses, with the member's own rights. Alternative: `dashboards` runs the
queries through `wallets.api` and returns the cards' data in one call; rejected, because it
repeats the wallet endpoints in a second contract and every card type would need server query
code. §XI gets a clarification (patch, 3.0.4): «`dashboards` stores configuration only and reads
no wallet data; clients run its cards' queries on the endpoints of the owning modules.» The
boundary itself does not change. `monorepo-structure.md` keeps `dashboards ──► wallets.api`, for typed ids.

**2. One table, cards as `jsonb`.** `dashboards (wallet_id, id, name, idx, version, cards)`, primary key
`(wallet_id, id)`, forced RLS, in `db/migration/dashboards/V0.3.0__dashboards.sql`. Cards are
always read and written with their dashboard and never queried alone, so a table of cards would
only add ordering and diffing. Cards have no ids: their position identifies them, and the web
keeps local keys while editing.

**3. `content` is a sealed trait with `@discriminatorName("type")`**, as the matchers of
`imports`: domain types with validated values, body types with raw ones, one `Validator` per type.
A new type is a new case, with no migration. Rules for later changes, written in
`domain-model.md`: a new setting of an existing type is optional; renaming or removing a type or
a setting needs a data migration. `FolderId` moves from the folders area to `wallets.api`, as
`AccountId` and `AssetId` before it; the contract does not change.

**4. Ids are not checked against the wallet** (§XI: logical references). It follows the ledger
filter, keeps saving independent of later changes in accounts, and reveals nothing: the caller
gets back the id they sent. The card must then never widen: a non-empty choice that resolves to
nothing shows a message, not the whole wallet.

**5. Whole-dashboard save with a version.** The update is `… WHERE id AND version`, and zero rows
become `DashboardNotFound` or `DashboardVersionConflict` after a read in the same transaction.
Create, move and delete take a transaction-scoped advisory lock per wallet, since the limit and `idx` span rows.
Move does not touch the version, so reordering tabs never breaks someone's editing. Delete takes
no version: it is confirmed in the UI.

**6. Grid in CSS.** `repeat(12, 1fr)` with fixed row units and `grid-auto-flow: row dense`; the width and
height set the spans through the classes of `design/`. Container queries switch to halves and to one column.
Dense flow can place a later small card before a larger one on screen while the reading order stays
the stored one; cards are independent of each other, so the order carries no meaning that this would lose.

**7. CDK drag and drop, no grid library.** Cards: `cdkDropList` with `orientation: 'mixed'`,
which sorts real grid items of different sizes; tabs: a horizontal list. It is already installed
and the model has no coordinates. First web task: a spike of mixed sorting with dense flow; if it
jumps, edit mode uses plain flow. Resizing is a small directive on pointer events that
snaps to the allowed widths and heights. The keyboard path is menu actions plus size fields, with `LiveAnnouncer`.

*Spike result (2026-12-18, task 4.1):* `cdkDropList` with `orientation: 'mixed'` copes with the dense grid, so the
fallback (plain flow in edit mode) is not needed. Checked in Chromium on a grid of cards of widths 3, 4, 6, 8 and 12 and
heights 2 to 4, where dense flow had already put a later card before an earlier one on screen (DOM order 1, 6, 2, 3, 4, 5
drawn as rows 1 6 / 2 3 5 / 4): dragging a narrow, a wide and a tall card across the whole grid in small steps moved the
placeholder once per card crossed, never back and forth, and a wide placeholder stayed put while the pointer moved
inside it. The placeholder is the card's own template (`*cdkDragPlaceholder`), so it takes the same spans. Dragging
starts from the grip (`cdkDragHandle`), so a card's content can still be scrolled and selected.

**8. Web structure.** `features/home/`: `home-page`, `DashboardsStore` (list and writes),
`DashboardDraft` (the edited copy: signals, dirty check), `card-grid`, `card-editor`, and
`cards/<type>/` with a view, a settings form and a pure function that turns data into lines. A
registry maps the type to its view, form, name, icon and default size, typed as
`Record<CardType, …>`, so a new server type without a view fails the build. `CardData` in the page's scope caches
balances, accounts, folders and the valuation per currency, so ten cards do not repeat a
request; a retry reloads only what failed. Sums use the exact decimal helpers of «Рахунки»;
what both features need moves to `core`.

**9. Unsaved changes.** A `canDeactivate` guard on `/home` and the wallet switcher ask through the shared
confirm dialog; `beforeunload` covers closing the window.

## UI design

Pages in `design/dashboards/mockup/`: `home-1600`, `home-tablet`, `home-phone-dark`,
`empty-1280`, `create-1280`, `no-cards-1280`, `menu-1280`, `edit-1600`, `edit-phone`, `editor-networth-1600`,
`editor-balances-phone`, `conflict-1280`, `states-1280` (loading, failure, nothing chosen exists,
no reporting currency, unpriced). New in the design system: the dashboard grid, the dashboard
card with its edit frame, and scrolling tabs. The page root is `.page-list`.

## Risks / Trade-offs

- [One valuation request per currency] → cached per page; at most a few currencies in practice. A
  batch parameter belongs to `add-analytics-trends` (several currencies at once).
- [Figures may be read at slightly different moments] → accepted; the same holds for «Рахунки».
- [A long «Баланси» scrolls inside its card] → height up to 6 rows and full height on a phone.
- [MCP tools can rewrite a dashboard] → the version is required, and the data is configuration only.
- [A card type from a newer server in an older open page] → it is shown as «Оновіть сторінку»
  instead of breaking the dashboard, and is sent back unchanged on saving, so it is never lost.

## Migration Plan

A new table only; nothing to convert. Rolling back leaves the table unused.
