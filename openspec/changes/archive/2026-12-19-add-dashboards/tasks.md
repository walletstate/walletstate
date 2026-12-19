# Tasks

## 1. Design

- [x] 1.1 Dashboard grid, dashboard card with its edit frame, and scrolling tabs in the design system (`gen_components.py`, `tokens/components.css`), light and dark
- [x] 1.2 Start `design/dashboards/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names and amounts
- [x] 1.3 Fill in the README, run `node tools/check-mockups.mjs`, look at every page
- [x] 1.4 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 Move `FolderId` to `wallets.api`
- [x] 2.2 Module `dashboards`: `DashboardId`, name, card sizes, `CardContent` (`NetWorth`, `Balances`), errors, bodies and validators
- [x] 2.3 Endpoints `listDashboards`, `createDashboard`, `updateDashboard`, `moveDashboard`, `deleteDashboard` with summaries and descriptions for MCP; registration in `ApiContract`; `sbt updateContract`

## 3. Backend

- [x] 3.1 Migration `dashboards/V0.3.0__dashboards.sql`: table, constraints, forced RLS; folder in `TestPostgres.Modules`
- [x] 3.2 `DashboardsQueries`, `DashboardsService` (lock, limit, renumbering, version check), routes, `DashboardsModule` in `WalletStateServer` and `Main`
- [x] 3.3 `ArchitectureSpec`: `dashboards` among the bounded contexts (the stale `analytics` goes)
- [x] 3.4 Unit tests: «Invalid fields are reported together», «Too many currencies», JSON round trip of every card type, unknown `type`
- [x] 3.5 Service tests: «First dashboard», «Limit of dashboards», «Cards are replaced in the given order», «Two members change the same dashboard», «Id outside the wallet»
- [x] 3.6 Service tests: «Another main dashboard», «Deleting the main dashboard»
- [x] 3.7 Service tests with RLS: «Shared by the members», «Another wallet's dashboard», «Isolation without the service»
- [x] 3.8 Route tests: statuses, error codes, auth

## 4. Web

- [x] 4.1 Spike: CDK mixed sorting with cards of different sizes and dense flow; record the result in `design.md`
- [x] 4.2 `DashboardsStore`, routes `/home` and `/home/:dashboardId`, tabs, menu, create and delete dialogs, empty states
- [x] 4.3 Card registry, `CardData` cache, card frame with loading, failure and nothing-found states; unit tests «One card fails», «Chosen folder was deleted»
- [x] 4.4 «Чиста вартість»: view, settings, pure sums; unit tests of its scenarios and of a missing reporting currency
- [x] 4.5 «Баланси»: view, settings, pure lines; unit tests of its scenarios
- [x] 4.6 Grid on the three layouts
- [x] 4.7 Edit mode: draft, drag, move actions with announcements, resizing, remove, save, cancel, leave guard, conflict and deleted-meanwhile states; unit tests «Cancelling», «Conflict on saving»
- [x] 4.8 Card editor with live preview; unit test «Adding a card»
- [x] 4.9 Error texts and Ukrainian translations of every new text

## 5. E2E

- [x] 5.1 «First visit», then «Adding a card», saved and shown after a reload
- [x] 5.2 «Switching tabs», «Deleted dashboard in the address»
- [x] 5.3 «Rearranging by keyboard», and the same by dragging
- [x] 5.4 «Leaving with unsaved changes»
- [x] 5.5 «Net worth in three currencies», «Folder and account»
- [x] 5.6 «The same dashboard on three widths»

## 6. Docs sync

- [x] 6.1 Constitution §XI clarification (3.0.4)
- [x] 6.2 `domain-model.md`: the dashboard entity, cards and their evolution rules; the analytics paragraph
- [x] 6.3 `monorepo-structure.md` and `CLAUDE.md`: the module exists and what it does
- [x] 6.4 Short proposals of the later pieces: `add-dashboard-spending-cards`, `add-dashboard-activity-cards`, `add-dashboard-chart-cards`
