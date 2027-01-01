# Tech Stack

What WalletState uses and why. How the code is shaped on top of it is in
[`coding-rules.md`](coding-rules.md).

## Decision summary

| Concern | Choice | Notes |
| --- | --- | --- |
| Build tool | **sbt 2.x** | All plugins we need have sbt 2 releases (native-packager, sbt-git / sbt-dynver). |
| Language | **Scala 3.9 LTS** | LTS line since 2026-09; requires JDK 17+. Braces style (`-no-indent`). |
| Runtime | **JDK 25 (LTS)** | Base image `eclipse-temurin:25-jre`; bump to the next LTS deliberately. |
| Effect system | **ZIO 2** | Layers for DI, `Clock`/`Random` for testability, ZIO environment for the request context. |
| HTTP | **zio-http** (`Endpoint` API) | Declarative endpoints are the contract; OpenAPI and Swagger UI generated from them. The zio-http `Client` calls outside services (the price sources). |
| Price sources | **NBU, CoinGecko, Inzhur** (public HTTPS) | NBU exchange-rate API; CoinGecko free API (optional demo key, about 30 calls a minute, 365 days of history); Inzhur's undocumented dashboard API. Base URLs in config. |
| Schema / JSON | **zio-schema** (+ zio-json) | One schema per model drives codecs, OpenAPI and examples. |
| Validation | **zio-prelude** `Validation` | Accumulates field violations into one `ValidationFailed`. |
| Database | **PostgreSQL 19** | RLS for tenant isolation, `jsonb` tags, `NUMERIC` money, `BIGINT` ids. |
| DB access | **Quill** (`quill-jdbc-zio`) | Typed queries with a shared naming strategy; explicit SQL allowed per constitution §VII. |
| Migrations | **Flyway** | Forward-only, auto-applied on startup, one folder per module. |
| Ids | **Snowflake** (in-app) | 42-bit ms time / 10-bit node / 11-bit sequence, opaque `Long` types. |
| Auth tokens | **JWT** (jwt-scala, HS512) | Stateless; HTTP-only cookies for the web app, bearer for API clients. |
| Access tokens | **Random secrets, SHA-256** | `wsat_` + 32 random bytes for one wallet of a user or for administration, stored as a hash, for MCP clients only. |
| AI assistants | **MCP** over Streamable HTTP | `POST /api/mcp` for a wallet and `POST /api/admin/mcp` for the global data, stateless JSON-RPC 2.0, protocol versions `2025-06-18` and `2025-11-25`; implemented directly on zio-http (no Scala MCP SDK fits zio-http); tools generated from the endpoint declarations. |
| Password hashing | **argon2id** (`argon2-jvm`) | Self-describing encoded hash, configurable cost. |
| Config | **zio-config** (HOCON + env) | Everything overridable by environment variable. |
| Logging | **zio-logging** + SLF4J/logback | Structured, request id / user / wallet ids as annotations; logback's built-in `JsonEncoder` when `LOG_FORMAT=json` (set in the image). |
| Tests | **zio-test** + **Testcontainers 2.x** | Real Postgres; own small ZLayer in `testkit` (no third-party ZIO wrapper). |
| Architecture checks | **ArchUnit** | Module boundaries and layering. |
| Packaging | **sbt-native-packager** → Docker | Multi-arch `linux/amd64` + `linux/arm64`, GHCR `ghcr.io/walletstate`. |
| CI | **GitHub Actions** | Fast checks on every pull request; e2e and multi-arch images on the release pull request or on demand. |
| Releases | **release-please** | A release pull request from the Conventional Commits titles; merging it tags `vX.Y.Z`, writes `CHANGELOG.md` and publishes both images to private GHCR packages (hosts pull with a read-only `read:packages` token). |
| Frontend | **Angular 22** (standalone, zoneless, signals, Signal Forms) | Own components on `design/` classes with Angular CDK for behaviour; English source text with Angular i18n, shipped in Ukrainian from `src/locale/messages.uk.json`; rules in [`web-coding-rules.md`](web-coding-rules.md). |
| Web client | **In-repo Scala generator** (`WebClientGen`, sbt project `codegen`) | Walks the endpoint declarations: Angular services, TypeScript types, branded ids, per-endpoint error unions; committed in `web/src/app/api/generated/`. |
| Web image | **nginx** | Serves the SPA with history fallback and proxies `/api` and `/version` to `API_UPSTREAM`. |
| Frontend tests | **Vitest** + **Playwright** | Component tests; e2e through the browser against `docker compose`. |
| Design | **`design/`** (static HTML and CSS) | Tokens, component references and each feature's mockups live in the repo and open without a build or an account; a Claude Design System Artifact may mirror them. |
| Local run | **docker compose** | Postgres + server (+ web). |

## Versions

Libraries are kept on their **latest stable** versions; the exact versions live in
`project/Dependencies.scala` only. At the time of writing (2027-01): Scala 3.9.0,
sbt 2.1.4, ZIO 2.2.0, zio-http 3.12.1, zio-schema 1.9.2, zio-json 1.1.3, zio-prelude 1.0.0-RC49 (no final 1.0 yet),
zio-config 4.1.3, zio-logging 2.5.5, Quill 4.8.6, Flyway 13.15.0, PostgreSQL JDBC
42.7.15, HikariCP 7.1.0, jwt-scala 12.2.1, argon2-jvm 2.12, logback 1.6.10,
Testcontainers 2.0.5, ArchUnit 1.5.1; plugins sbt-native-packager 1.13.0, sbt-dynver
5.2.0, sbt-scalafmt 2.6.2 (scalafmt 3.11.5). Web (versions in `web/package.json`):
Angular 22.3.4 and CDK 22.3.6, TypeScript 6.0 (Angular 22 does not support 7), Vitest 5.1,
jsdom 31.2, Playwright 1.66, ESLint 10 with angular-eslint 22.9 and typescript-eslint 8.79,
Prettier 3.10; Node 26 for builds.

`dependencyOverrides` are allowed only with a comment naming the bug they work
around.

## Known constraints

- **zio-http 3.12.x has no union-typed `orOutError`.** Endpoint errors are declared
  through the kernel macro `.errors[E1 | E2 | …]`, which builds the union codec,
  status and examples at compile time. Re-check on every zio-http upgrade — a
  built-in replacement would simplify the helper.
- **zio-schema generic case classes share one OpenAPI component name.** Error
  envelopes therefore get an explicit per-error `TypeId`; an OpenAPI test guards it.
- **JDK 25 warns about `sun.misc.Unsafe`** from `scala.runtime.LazyVals`; harmless,
  tracked until fixed upstream.
- **Quill 4.8.6 depends on zio-json 0.7.x** while zio-http needs 1.x; `build.sbt`
  relaxes the zio-json version scheme (Quill uses it only for its jsonb encoders).
- **jsdom stays on 31.2.x** until a stable Vitest supports 31.3: Vitest 5.1.2 cannot read a
  `Blob` of jsdom 31.3.0 (vitest-dev/vitest#12288).
- **sbt 2 runs as a background server**: several commands go in one argument separated
  by `;` (`sbt "scalafmtCheckAll; test"`); environment variables are fixed when the
  server starts (aliases such as `updateContract` run explicit `runMain`s, not an env
  switch); after deleting a source file, run `server/clean` if a task reports the
  missing file from the disk cache. sbt-dynver computes the version when the server
  loads the build, so after new commits run `reload` (e.g.
  `sbt "reload; server/Docker/publishLocal"`) or the image and `/version` carry a stale
  version. CI starts sbt fresh, so releases are unaffected.
- **Docker tags reject `+`**, so sbt-dynver uses `-` as separator.
- **The web client generator reads zio-http's package-private codec tree** (it lives in
  package `zio.http.webclient` of the `codegen` project). A zio-http upgrade can break it;
  the probe endpoints and their server-encoded fixtures, type-checked by the web build,
  catch that.
- **sbt 2 runs tests from `*-tests.jar`**, which ArchUnit's `DO_NOT_INCLUDE_TESTS` does
  not recognise; `testkit.ProductionClasses` excludes it.
- **The JRE base image has no curl/wget**; the image healthcheck talks HTTP through
  `bash` and `/dev/tcp`.

## Things explicitly not chosen

- **UUID ids** — 16 bytes per key and per foreign key; Snowflake `BIGINT` halves
  index size and stays time-ordered.
- **Database-generated ids** — entities get their id in `Entity.make`, before any
  database round trip.
- **A separate database or schema per tenant** — one schema with `wallet_id` and
  RLS; partitioning by wallet stays possible.
- **A separate database per module** — one Postgres with per-module tables and
  migration folders; extraction is a later step the boundaries allow.
- **Scala.js frontend** — Angular's ecosystem wins; duplicated models are avoided by
  client generation.
