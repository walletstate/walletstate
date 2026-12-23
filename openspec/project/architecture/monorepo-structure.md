# Monorepo Structure

One repository, one sbt build for the backend, shared tooling and a coordinated
release.

## Layout

```
walletstate/
├── openspec/                 # specifications (source of truth)
├── build.sbt                 # root sbt build (one `server` project today)
├── project/                  # sbt meta-build: plugins, Dependencies
├── docker-compose.yml        # db + server + web (also the e2e stack)
├── server/
│   └── src/
│       ├── main/scala/online/walletstate/
│       │   ├── *.scala       # bootstrap (root package): Main, WalletStateServer, ApiContract
│       │   ├── common/       # kernel: ids, contexts, IdGenerator, AppError, endpoint helpers, db (Quill and its transaction helpers, migrations)
│       │   ├── auth/         # infrastructure: auth contexts, tokens, middleware, cookies, access hooks
│       │   ├── mcp/          # infrastructure: the MCP endpoints and their tools generated from the contract
│       │   ├── users/        # bounded contexts — each: domain/ db/ service/ http/ api/
│       │   ├── wallets/      # the wallet core: <area>/{domain,db,service,http} + api/
│       │   │   ├── management/   # wallets, membership, invites
│       │   │   ├── access/       # personal access tokens for MCP clients
│       │   │   ├── assets/       # global catalogue and custom assets
│       │   │   ├── analytics/    # totals over the ledger; no db layer, its queries are in entries
│       │   │   └── …             # folders, accounts, entries, prices, …
│       │   ├── imports/
│       │   ├── dashboards/   # dashboards and their cards (configuration only)
│       │   ├── marketdata/   # daily price jobs: domain/ db/ sources/ (outbound HTTP) service/ api/
│       │   ├── icons/        # icon files
│       │   └── admin/        # administration endpoints over other modules' api
│       ├── main/resources/db/migration/<module>/   # Flyway, one folder per module
│       └── test/scala/online/walletstate/
│           ├── testkit/      # Postgres container layer, fixtures, helpers
│           └── <module>/
├── design/
│   ├── tokens/               # design tokens — the single source, imported by web/
│   ├── fonts/                # webfont files, served by the web app itself
│   ├── components/           # component reference pages, amount.js
│   ├── brand/                # brand mark and app icon (SVG)
│   ├── shell/, patterns/     # app shell and UI pattern references
│   └── <feature>/            # mockups of each feature: static pages, index, README with the approval
├── web/                      # Angular SPA (see web-coding-rules.md)
│   ├── src/app/api/generated/  # client generated from the endpoint declarations (committed)
│   ├── src/app/{core,ui,shell,features}/
│   ├── e2e/                  # Playwright against docker compose
│   └── Dockerfile, nginx/    # nginx image; built with the repo root as context (imports design/)
├── docker/postgres/          # database init (non-superuser application role)
└── tools/                    # dev and data scripts: build, image and migration checks
    ├── codegen/              # sbt project `codegen`: web client generator (dev tool, not shipped)
    └── design/               # generators: component references, new mockups, the optional Design System Artifact
```

`build.sbt` and `project/` stay at the repo root so further sbt projects can be
aggregated as siblings of `server` without moving the build.

Modules are created when their first capability is implemented, not up front.

## Server modules

| Module | Kind | Owns |
| --- | --- | --- |
| `common` | kernel | Typed id primitives and kernel ids, auth context types, `IdGenerator` (Snowflake), `AppError` and categories, `.errors[...]` and base endpoint helpers, `WalletStateRoutes`, `WalletStateModule`, persistence primitives (Quill context with its transaction helpers, migrations, role check). No tables. Depends on nothing. |
| `auth` | infrastructure | Token service, cookie/bearer extraction, middleware, the `WalletAccess` and `AccessTokenResolver` hooks (implemented by `wallets`). No tables. Depends on `common`. |
| `mcp` | infrastructure | The Model Context Protocol endpoints `POST /api/mcp` and `POST /api/admin/mcp` (Streamable HTTP, stateless, JSON), one implementation with a profile each: authenticates an access token of the endpoint's target through `AccessTokenResolver`, lists one tool per wallet-level or admin-level operation of the contract (those declared `tool = false` excepted) and runs a tool call through the server's own API routes in-process with a 60-second bearer token. No tables. Depends on `common` and `auth` only; built in `WalletStateServer` over the composed routes, not a `WalletStateModule`. |
| `system` | infrastructure | Health (`/health/live`, `/health/ready`) and build version (`/version`) routes, outside the API contract. No tables. Depends on `common`. |
| `users` | bounded context | Users, credentials, system role, registration, login, bootstrap admin. |
| `wallets` | bounded context | The wallet core, one area sub-package each: `management` (wallets, membership, invites, settings), `access` (personal access tokens for MCP clients), `assets` (global catalogue and custom assets), later folders, accounts (incl. system accounts), wallet assets, subjects, deposits (deposit terms on subjects, accrual schedule), tags, entries and postings with versions, the queue of `Unsorted` with transfer pairs and merges (`unsorted`), balance assertions, prices (market, derived, manual) and conversion, and the analytics queries over these tables. |
| `imports` | bounded context | Lookups and mappers with the mapping engine and preview (`imports-mappers`); sources, deliveries and items of webhooks; after a commit it has an unambiguous transfer pair merged. Reads accounts, assets and the zone through `wallets.api.LedgerRefs`, checks and writes entries through `wallets.api.EntryDrafts`, merges pairs through `wallets.api.TransferPairs`. |
| `dashboards` | bounded context | Saved dashboards of a wallet: names, order, cards with their settings and sizes, versions. Configuration only: the web runs the cards' queries on the wallet endpoints, so the module reads no wallet data and uses only ids and the ledger filter with its validator from `wallets.api`. |
| `marketdata` | bounded context | The daily price jobs (`NbuRates`, `CoinGecko`, `Inzhur`, `BondAccrual`), their asset mappings and runs, the scheduler and the source clients (`sources/`); publishes `PriceJobs` for `admin`. Reads global assets and bond terms and writes market prices only through `wallets.api` (`GlobalAssets`, `GlobalBondTerms`, `MarketPrices`); on start it moves `coingecko` identifiers of global assets into its mapping. Runs after `wallets` and `imports` in the server's module order. |
| `icons` | bounded context | Icon pictures (PNG, JPEG, WebP, AVIF, SVG): content-addressed storage, upload, editing purposes and keywords, serving; global and wallet sets; publishes `IconId`, `Icons` (reference check) and `GlobalIcons` (admin). |
| `admin` | bounded context | Administration endpoints under `/api/admin/...` for users with the `Admin` role, one `<Feature>Endpoints` / `<Feature>Routes` pair per feature (`GlobalAssetsEndpoints` / `GlobalAssetsRoutes`, `AdminPriceJobsEndpoints` / `AdminPriceJobsRoutes`, …); no tables of its own yet; changes other modules' data only through their `api`. |

**Why `wallets` is large.** Data that belongs to a wallet and is joined in balances and
reports (postings, accounts, assets, prices) cannot be moved to another database, so it
stays in one module; a boundary is drawn only where the data can live apart. Inside
`wallets`, each area has the usual layers (`wallets/<area>/{domain,db,service,http}`);
areas call each other's services directly and may use foreign keys between their
tables; `WalletsModule` builds every area, and `db/migration/wallets` holds all their
tables. Other modules see only `wallets.api`: `GlobalAssets` (the global-catalogue
operations, with the asset request/response shapes and their validators that `admin`
shares), the price and bond ports, the ledger filter with its validator (`LedgerFilterQuery`, `LedgerFilterValidation`) that `dashboards` saves in cards, and for `imports` `LedgerRefs` (accounts, enabled assets,
system accounts, the wallet's zone), `EntryDrafts` (a write-free check of entry drafts and
their write) and `TransferPairs` (the sole partner of an imported entry and its merge),
with the types they use (`AccountId`, `AccountType`, `Amount`, `EntryKind`, …).

**API paths** name the resource, not the module (`/api/assets`, later `/api/accounts`),
because module boundaries may move while the public contract should not; the wallet is
the one in the token. Admin operations live under `/api/admin/...` in the `admin` module.

Dependencies between bounded contexts go only through published `api` packages:

```
common ◄── auth ◄── every bounded context
             ◄── mcp            (no module depends on mcp)

wallets    ──► users.api, icons.api   (members are users; icon ids)
imports    ──► wallets.api            (ledger references, entry drafts, transfer pairs)
dashboards ──► wallets.api            (ids, the ledger filter and the step of a chart in cards)
marketdata ──► wallets.api            (reads global assets and bond terms, writes market prices)
icons      ──► (none)
admin      ──► wallets.api, icons.api, users.api, marketdata.api (global assets and prices, global icons, users, price jobs)
```

No cycles; no module reads another module's tables; no cross-module foreign keys
(constitution §XI). An ArchUnit test fails the build on a violation.

## Contract and clients

The API contract is the server's zio-http endpoints (constitution §II), registered as
named operations in each module's `<X>Endpoints.endpoints` (collected in `ApiContract`).
OpenAPI is generated at startup from the server's routes and served at
`/api/docs`. The web client is generated from the same declarations by
`WebClientGen` in the `codegen` sbt project (a dev tool, not shipped): Angular services,
TypeScript types, branded ids and each endpoint's error union, written to
`web/src/app/api/generated/` by `sbt updateContract` and checked by codegen's tests.
API paths start with `/api`. The MCP endpoints `/api/mcp` and `/api/admin/mcp` are not part of the
contract: their tools are derived at start-up from the wallet-level and the admin-level operations
(`ApiOperation.level`, `readOnly`, `tool`, summary and description), so a new endpoint is a new tool
without MCP code. `ContractSpec` pins the list of admin tools. A separate `shared` Scala
module is extracted only if a second Scala consumer (e.g. a standalone importer
service) needs the contract.

## Feature slices

Three foundations come first, in order: `scaffold-server-foundation` →
`scaffold-design-foundation` → `scaffold-web-foundation`. After that every feature
is **one OpenSpec change that delivers backend, design and web together**:

1. **Design** — the feature's screens as static pages in `design/<feature>/mockup/`, approved
   by the owner there (`design/README.md`).
2. **Contract** — endpoints and their declared errors; the web client is
   regenerated. From here web and backend can proceed in parallel.
3. **Backend** — per `coding-rules.md`.
4. **Web** — per `web-coding-rules.md`, on the generated client.
5. **E2E** — Playwright scenarios through the browser against `docker compose`.
6. **Docs sync** — `domain-model.md` and the mockups match what was built.

A feature is done when service, component and e2e tests pass. Changes without UI
(data migration) say so in their proposal and skip steps 1, 4
and 5.

## Build & release

- `sbt` from the repo root builds and tests the server; versions are centralised in
  `project/Dependencies.scala`.
- One git tag `vX.Y.Z` versions everything (git-describe based).
- Images: the server (`ghcr.io/walletstate/server`, sbt-native-packager) and the web app
  (`ghcr.io/walletstate/web`: nginx serving the SPA and proxying `/api`, built from `web/Dockerfile`
  with the repo root as context), both for `linux/amd64` and `linux/arm64`. Web checks:
  `npm run check` and `npm run e2e` in `web/`.
- CI is GitHub Actions (`.github/workflows/`):
  - `checks.yml` — every pull request into `main`: migration files against the latest release
    (`tools/check-migrations.mjs`), formatting, server and codegen tests, `npm run check`;
  - `full-checks.yml` — every pull request into `main`, or a manual run: e2e and the
    multi-arch images (`tools/check-image.sh`);
  - actions are pinned to commit SHAs; `.github/dependabot.yml` keeps the pins current;
  - `release.yml` — on every push to `main`, release-please keeps a release pull request
    (next version and `CHANGELOG.md` from the Conventional Commits titles). Runs for the
    bot's pull request wait until the owner approves them ("Approve and run"). Merging it
    creates the `vX.Y.Z` tag and GitHub Release, and the same run publishes both images
    to `ghcr.io/walletstate` as `X.Y.Z` and `latest` (private packages).
- `0.x`: the API carries no compatibility guarantee; a release upgrades the
  database of an older one (constitution §VIII).

## Open questions

- Transport when a module is extracted (HTTP first; events only if needed).
- Analytics read store (primary DB, read replica or own store) — deferred.
