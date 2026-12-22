# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Repo Is

The monorepo for **WalletState** — a personal-finance and investment tracker built on a
**double-entry ledger**, self-hostable and designed
as a multi-tenant service (the **wallet** is the tenant). We use **spec-driven
development** with **[OpenSpec](https://github.com/Fission-AI/OpenSpec)**: every
capability is specified before it is built.

**Status:** `main` has the ledger, accounts, assets, prices, subjects, deposits,
bonds and funds, category analytics, dashboards, webhook imports, users and shared wallets are
implemented (`openspec/specs/`). Every planned feature is a short proposal in
`openspec/changes/` (`openspec list`), to be expanded with specs, design and tasks
before implementation.

## Branches and pull requests

- `main` only moves through pull requests; nothing is committed or pushed to it directly.
- One branch per OpenSpec change, named after it (`add-assets`), from current
  `main`. The PR carries the whole vertical slice, including the archive of the change.
- Before opening or updating a PR: `node tools/check-migrations.mjs`, `sbt "scalafmtCheckAll; scalafmtSbtCheck; test"`, `npm run check` and
  `npm run e2e` in `web/` pass.
- PRs are squash-merged; the PR title follows the commit format.
- CI: every pull request runs `checks.yml` (migration files, formatting, server and codegen tests, web
  check). The full checks (plus e2e and multi-arch images) run on CI only on the release
  pull request. Feature and fix PRs never get the `full-checks` label or a manual run of
  `full-checks.yml` (the free runner minutes are scarce): run the full checks locally
  and report them in the PR body.
- Releases: release-please keeps a release pull request open (version and `CHANGELOG.md`
  from the squash titles), labelled `full-checks`. Its runs wait until the owner clicks
  "Approve and run" on it; merge it only after its checks and full checks are green.
  Merging it is the release: the `vX.Y.Z` tag, the GitHub Release and both images in
  `ghcr.io/walletstate` (`X.Y.Z`, `latest`). Only the owner merges it.
- A hook (`.claude/hooks/guard-main.sh`) blocks commits on `main` and pushes to it.

## The /change flow

`/change <change-name>` or `/change "<idea>"` takes one change (feature, fix or
improvement) from its proposal to a pull request in its own worktree
(`.claude/skills/change/SKILL.md`). It stops at three gates for the owner: **plan**
(specs, design, tasks; or park a new idea in the backlog), **mockup** (when the UI
changes) and **final review** (before the push and the PR). Run it on Opus; it hands the
long stretches to subagents in `.claude/agents/`: `server-dev` and `web-dev` (Sonnet),
`verifier` and `snapshotter` (Haiku), `reviewer` (Opus). Mockups are static pages drawn and
approved in `design/<feature>/` (`design/README.md`); no Claude artifact is needed. Path rules in `.claude/rules/`
point server and web work at the coding rules.

## Source of truth

Read these before changing anything:

- `openspec/project/constitution.md` — **non-negotiable principles** (v3.0.4)
- `openspec/project/product-overview.md` — vision, personas, scope, glossary
- `openspec/project/architecture/domain-model.md` — entities, invariants, data model
- `openspec/project/architecture/coding-rules.md` — **how server code is written**
- `openspec/project/architecture/web-coding-rules.md` — **how web code is written**
- `openspec/project/architecture/tech-stack.md` — technologies and versions
- `openspec/project/architecture/monorepo-structure.md` — layout and module boundaries
- `openspec/specs/<capability>/spec.md` — deployed capabilities (via `/openspec-archive-change`)
- `openspec/changes/<change-name>/` — in-flight proposals

Rule: **spec before code.** If implementation contradicts a spec, update the spec
first, then the code.

## Tech stack

Scala 3.9 LTS (braces), sbt 2, JDK 25, ZIO 2, zio-http `Endpoint` API, zio-schema,
Quill, PostgreSQL 19 with RLS, Flyway, JWT, argon2id, Snowflake ids (opaque `Long`),
zio-test + Testcontainers 2.x. Libraries stay on latest stable versions. Frontend:
Angular 22 (signals, Signal Forms, CDK) with a client generated from the endpoint
declarations; Vitest and Playwright.

Commands (sbt 2 runs as a server; chain commands with `;` in one argument):
- `sbt "scalafmtCheckAll; scalafmtSbtCheck; test"` — format check and all server tests (Docker required).
- `node tools/check-migrations.mjs` — migration files against the latest release tag.
- `sbt updateContract` — accept a contract change: regenerate the web clients
  (`codegen` project); commit the diff. The probe OpenAPI snapshot is accepted by hand
  with the `cp` its failing test prints.
- `sbt "reload; server/Docker/publishLocal" && docker compose up -d --build` — run locally
  (`reload` refreshes the git-derived version in the long-running sbt server); the app is
  on http://localhost:8080.
- In `web/`: `npm start` (dev server in Ukrainian proxying `/api` to a server on 8081; `npm run start:en` shows the English source text), `npm run check`
  (format, lint, types, unit tests), `npm run e2e` (Playwright against docker compose).

## Monorepo structure

```
server/   modular monolith: common (kernel) + auth (infra) + users, wallets (the
          wallet core, in area sub-packages, analytics queries among them), imports, dashboards (configuration
          only), marketdata, icons, admin, mcp (infra: the MCP endpoint)
design/   design tokens (single source), components, per-feature mockups
web/      Angular SPA on a client generated from the endpoint declarations
tools/    dev tools: codegen (web client generator, sbt project), design generators,
          checks
openspec/ specifications
```

Modules are created when their first capability is implemented.

## Conventions (see the docs for detail)

- **Every feature is a vertical slice**: one OpenSpec change delivers design
  (mockups), contract, backend, web and e2e together — see "Feature slices" in
  `monorepo-structure.md`.
- **Wallet is the tenant** — isolation in the service layer and by Postgres RLS.
- **Double-entry**: entries with N postings, balanced per asset; categories are
  `Income`/`Expense` accounts; entries are versioned, balances derived.
- **Typed ids and typed errors**: opaque Snowflake ids; errors are case classes with
  a category, declared by the service and its endpoint (`.errors[...]`), checked at
  compile time.
- **Modular boundaries**: modules talk only through published `api` packages; no
  cross-module tables or foreign keys.
- **Migrations**: Flyway, forward-only, one folder per module; files are named after the
  planned release (`V0.1.0__name.sql`), editable until it ships and frozen after it; a new
  file takes the next number after the highest one of that release on `main` (`V0.2.0` → `V0.2.1`).
- **Invented data only**: every person, username, amount, balance, account or card
  number, IBAN, bank account id and owner tag in mockups, OpenSpec changes and specs, tests,
  fixtures, seeds, commit messages and PR texts is made up; nothing is copied from a real
  wallet, database, bank export or screenshot. The owner's descriptions, screenshots and data
  read through the wallet's MCP server may be real: take only the shape of the problem from
  them and invent the names, amounts, quantities, dates and sets of assets. Public reference
  data (currency codes, tickers, ISINs of public securities, bank names) may be real, but not
  in a combination that repeats a real portfolio.

## Skills

OpenSpec 2.x installs its workflows as skills in `.agents/skills/` (linked from
`.claude/skills/`); refresh them with `openspec update` after upgrading the CLI.

- `/openspec` — routes a request in plain words to the right OpenSpec skill, or says where
  a change stands.
- `/openspec-propose` — start a new change: `openspec/changes/<name>/` with
  `proposal.md`, delta `specs/`, `design.md` and `tasks.md`.
- `/openspec-apply-change` — implement the tasks of an in-flight change.
- `/openspec-archive-change` — archive a completed change: merge its delta specs into
  `openspec/specs/<capability>/spec.md` and move it to `openspec/changes/archive/`.
- `/openspec-explore` — thinking-only mode for investigating ideas and requirements;
  never implements.
- `/openspec-sync-specs` — merge a change's delta specs into `openspec/specs/` without
  archiving.
- `/project-docs` — maintain the durable governance docs under
  `openspec/project/`. See `.claude/skills/project-docs/SKILL.md`.
- `/change` — the whole flow for one change, with the owner's gates (above).
- `/commit` — stage and commit current changes using the repo's simplified
  Conventional Commits format. See `.claude/skills/commit/SKILL.md`.
