# Coding Rules (server)

> **Status: in force.** All server code follows these rules.

How server code is written. The constitution says *what* must hold; this document
says *how* code is shaped so every module looks the same. A change that breaks a
rule either fixes the code or amends this file first. The shape: declarative
endpoints, thin routes, context in the ZIO environment, Quill queries in traits,
typed errors, wallet isolation and module boundaries.

## 0. Toolchain

- Scala **3.9 LTS**, sbt **2.x**, JDK 25 (runtime image `eclipse-temurin:25-jre`).
- Libraries are kept on their latest stable versions; versions live in
  `project/Dependencies.scala` only. No `dependencyOverrides` without a comment
  saying which bug it works around.

## 1. Module layout

Each bounded context (`users`, `wallets`, `imports`, `dashboards`, `marketdata`, `icons`, `admin`)
is one package with the same shape:

```
online/walletstate/<module>/
  domain/      entities, ids, value objects, pure rules; errors in <Module>Errors.scala
  db/          <X>Queries traits (Quill), row types only where §2 allows them
  sources/     clients of outside HTTP services (only a module that calls one: marketdata)
  service/     <X>Service trait + <X>ServiceLive
  http/        <X>Endpoints trait + object, <X>Routes class, DTOs (only where needed)
  api/         the ONLY package other modules may import
  <Module>Module.scala   the module class (WalletStateModule) and its ZLayer
```

- Inside a module: `http → service → db → domain`. `domain` imports nothing from
  zio-http, Quill or JSON codecs (zio-schema is allowed — it describes data).
- Across modules: only `<other>.api.*` and the `kernel` (shared ids, auth context,
  `AppError`, endpoint/error helpers). An architecture test enforces this.
- A module reads and writes only its own tables. Cross-module effects (e.g. "wallet
  deleted") go through the other module's `api`.
- **Areas.** A large module (`wallets`) is split into area sub-packages, each with the
  same layers: `wallets/<area>/{domain,db,service,http}` (`management`, `assets`, …),
  errors in `<area>/domain/<Area>Errors.scala`. The module keeps one `api/`, one
  `<Module>Module.scala` that builds every area, and one migration folder. Areas may
  call each other's services and use foreign keys between their tables; the layer rule
  holds inside each area, and other modules still see only `wallets.api`. An area never
  uses another area's `db` layer: when a write needs another area's rule inside its own
  transaction (a tree lock, a lookup), the owning service offers a method named
  `…InTransaction` that opens no transaction and runs in the caller's
  (`folders.lockTreeInTransaction(kind)`, `walletAssets.enabledInTransaction(ids)`).
- **What `api/` holds.** The service traits other modules call and every type in their
  signatures (ids, entities, commands, filters, errors) live in `api/` itself, and the
  module's own areas import them from there; re-exporting area types (`export`, type
  aliases) does not count, because the architecture test sees the original class.
  Implementations, row types, validators and HTTP DTOs stay in the area, except request shapes and their validators that another
  module accepts too (`AssetBodyValidation`, `LedgerFilterValidation`).

## 2. Domain

- Entity shape: `Entity` case class, `Entity.Data` (create/update
  input) and `Entity.make(..., data)` building a new entity with a fresh id.
- **Ids are opaque types over `Long`**, one per entity, declared in one line:
  ```scala
  opaque type WalletId = Long
  object WalletId extends IdCompanion[WalletId]
  ```
  `IdCompanion` (kernel) provides `fromLong`, `parse`,
  `path(name)`, `Schema` (JSON **string** — JS loses precision above 2^53), an
  OpenAPI example, `Ordering` and Quill encoders. The representation never leaks:
  outside the companion an id has no `Long` methods, so code cannot depend on it.
- **Ids are Snowflake ids** generated in the app by one shared `IdGenerator`
  service (ids are unique across all entity types):
  `1 sign bit | 42 bits ms since 2026-01-01T00:00:00Z (until ~2165) | 10 bits node | 11 bits sequence`.
  The generator is monotonic: if the clock goes back it keeps the last millisecond;
  on sequence overflow (2048/ms) it takes the next millisecond. Its step is a pure
  function, tested without a clock. Node is `0` until multi-instance deployment,
  then it comes from config.
- Ids are never generated with `Random`/`UUID` or by the database; services take
  them from the injected generator, `ids.next[WalletId]` (the type must have an
  `IdCompanion`). DB columns are `BIGINT`.
- Validated values (names, invite codes, amounts) are built through a
  `Constraint[Raw, T]` (kernel `common.validation`): the rules it checks, in order, and
  `validate(raw): Validation[Rule, T]` with the first rule the value breaks
  (`Constraint.text(...)` covers trimmed text with length and a named pattern). Once
  constructed, a value is valid.
- **Value types and enums get their companion from the kernel** (`common.values`), like ids:
  ```scala
  opaque type FolderName = String
  object FolderName extends ValueCompanion[String, FolderName](Constraint.text(maxLength = 64))

  enum FolderKind { case Accounts, Assets }
  object FolderKind extends EnumCompanion[FolderKind]
  ```
  `ValueCompanion` provides `constraint`, `from`, `value`, the `Schema` and the Quill
  encoders; a decimal (a money amount) extends `DecimalCompanion[T](sign, holds)` instead:
  the same members, with the plain-text constraint (sign rule, at most 38 digits and 18 decimal
  places), a JSON-string `Schema` and `unchecked` for derived values. Decimals are added exactly
  (`a.bigDecimal.add(b.bigDecimal)`): Scala's `BigDecimal.+` rounds to 34 digits.
  `EnumCompanion` provides `constraint`, and `WalletStateQuill` encodes every
  enum whose companion extends it (the enum's `Schema` stays `DeriveSchema.gen` in its
  companion). Domain code declares no Quill types itself; a kernel companion may carry
  encoders, except an enum's: the compiler emits static forwarders for a companion's
  members into the class, and only opaque types have no class. A type whose JSON or
  construction differs (`Password`) writes its own companion.
- **Rules are pure functions** — authorization policies, state transitions,
  ledger balancing. Services load data, call the rule, persist the result.
- **One type by default** for entity and DB row: the entity is the row while every
  field is a column, and a field's name is its column's name (`walletId` ↔ `wallet_id`).
  Opaque ids and values, enums, `jsonb` maps and `wallet_id` are not shape differences:
  they get encoders, not a row type. A row type (in `db/`) is allowed only for
  - an aggregate stored in several tables (an entry and its postings), assembled in the queries;
  - columns the entity does not have (denormalised data, hashes, order or cursor keys);
  - read models and projections (joins, aggregates, analytics).
- An API body differs from the entity when the API hides or reshapes fields: a view
  (`FolderView`, `AssetView`) leaves out `walletId` and other internal fields; request
  bodies carry raw values until validation.

## 3. Errors

- Kernel: `trait AppError { def message: String }` and **categories**
  `Unauthorized`, `NotFound`, `Forbidden`, `Conflict`, `Invalid` (semantic, not HTTP).
- Each error is a **case class with data** extending one category; a module groups
  its errors in a sealed trait in `domain/<Module>Errors.scala`:
  ```scala
  final case class WalletNotFound(id: WalletId) extends WalletError, NotFound {
    def message: String = s"Wallet ${id.toLong} not found"
  }
  ```
  Errors are not `Throwable` and know nothing about HTTP.
- Service methods declare **exact** errors as unions:
  `def join(code: InviteCode): UserIO[InviteNotFound | InviteExpired, Wallet]`.
- Endpoints declare the same union: `.errors[InviteNotFound | InviteExpired]` (one
  error: `.errors[InviteNotFound]`). The helper (a macro) derives at compile time the
  error code (class name), the HTTP status (from the category), the body schema and an
  example, and orders the errors by name, so the contract does not depend on how the
  union is written. Routes call services directly — no `mapError`. A service error
  not declared by its endpoint, an error without a category, a member that is not an
  `AppError` or one covered by another member is a compile error.
- Response body: `{ "error": "<Code>", "message": "...", "details": { <error fields> } }`.
  `error` is the API contract (the UI translates by it); `message` is for developers.
- Malformed input → 400 `InvalidRequest` with zio-http's failure name in
  `details.reason` (the base endpoint overrides zio-http's default codec-error body); an
  unknown route → 404 `RouteNotFound`. Both are kernel `AppError`s in the same shape. The auth middleware's errors are
  `auth.AuthError` case objects (`Unauthorized` → 401, `NotWalletMember` → 403) in the
  same `{ error, message, details }` shape; they are common to every protected route, so
  endpoints do not declare them and the web client lists them from `AuthError.codes`.
  Defects → 500 without details, logged once with request id.
- Expected DB outcomes (unique violation, no row) are translated into domain errors
  in the service right where the query runs (`common.db.SqlErrors`:
  `insertAccountRow(row).failOnDuplicate(AccountNameTaken(name))`); any other DB failure
  is a defect (`orDie`).
- Error codes are part of the API contract: the generated web client lists every code
  (declared errors, auth and kernel codes), so adding, renaming or removing an error class
  shows in its diff. The probe OpenAPI snapshot checks the error schemas and examples.

## 4. Service layer

- `trait WalletsService` + `final case class WalletsServiceLive(...)` with
  `val layer = ZLayer.fromFunction(...)` in the companion.
- The caller's context comes from the **ZIO environment**:
  `type WalletIO[E, A] = ZIO[WalletContext, E, A]`, `UserIO[E, A] = ZIO[UserContext, E, A]`.
  Services never take `(caller, wallet)` parameters.
- A wallet-scoped use case runs in `quill.inWallet { ... }`: one DB transaction that
  reads `WalletContext` from the environment and sets the RLS variable
  (`app.wallet_id`, transaction-local). Non-wallet work uses `quill.global { ... }`.
- Services trust the wallet in `WalletContext`: who may act in it (membership, roles)
  is decided before the context exists — when a wallet token is issued and by the auth
  middleware on every wallet request — not by RLS.
- Time and randomness only via ZIO `Clock` / `Random`. Timestamps that are stored
  come from `WalletStateClock.now` (kernel): the clock at Postgres's microsecond precision.
- **Outside HTTP services** are called only from `sources/` (a layer beside `db/`: used by
  `service`, uses `domain`), with the zio-http `Client`, a timeout, a per-source throttle and
  retries on `429`/`5xx`. Base URLs and keys come from the module's config; keys go in headers,
  never in URLs or logs, and no user or wallet data is sent. Answers are parsed leniently.
- **Background work** of a module (a scheduler, a run started by a request) is forked on the
  module's scope (`forkIn`), never `forkDaemon`, so it stops with the server. Each unit of work
  catches and logs its own failures (`catchAllCause` + `logErrorCause`) so one failure never ends a
  loop, and records an interruption in an uninterruptible finalizer.

## 5. Persistence

- Quill with one shared context per app: naming strategy
  `SnakeCase + PluralizedTableNames + PostgresEscape`. No per-query `querySchema`; the one
  exception is a row type whose name is not its table's (`AccountRow` → `accounts`), mapped
  once in its `<X>Queries` (`querySchema[AccountRow]("accounts")`) with no column renames.
- Encoders come with the type: ids and value types from their kernel companions
  (`IdCompanion`, `ValueCompanion`), enums from `WalletStateQuill` for every enum whose
  companion extends `EnumCompanion`; never redeclared in a `<X>Queries` trait. A
  module-specific composite declares its one encoder in its `<X>Queries`: a `jsonb` field keeps its domain type and maps to Quill's `JsonbValue[T]` (zio-json
  codecs), e.g. `Map[IdentifierKey, IdentifierValue]` ↔ `JsonbValue[Map[String, String]]`.
- Queries live in `<X>Queries` traits as `inline def`s, mixed into the service.
  They are typed Quill queries (`rows.filter(...).sortBy(...)`, subqueries with
  `.nonEmpty` for EXISTS).
- Raw SQL (`sql"…"`) only where Quill cannot express the query: recursive CTEs, window
  functions, advisory and row locks (`FOR UPDATE`), `LATERAL` and set-returning functions in
  `FROM` (`jsonb_each_text`, `unnest`), grouping by an expression (`date_trunc` in a zone),
  RLS/session statements. A Postgres operator or function Quill
  lacks (jsonb `?`, `?|`, `@>`, `ILIKE`, `= ANY(array)`, row-value comparison for keyset
  paging) is wrapped once as a typed `inline` extension method in `common.db` and used
  inside typed queries; it is never written inline in a `<X>Queries`. Sets of ids are lifted
  as Postgres arrays (Quill's array encoding), never joined into a string.
- RLS only confines a transaction to its wallet's rows; it never checks who the caller
  is. Every wallet-scoped table has `wallet_id BIGINT NOT NULL` leading its primary key
  / main index, and RLS enabled **and forced** with exactly this policy:
  ```sql
  ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
  ALTER TABLE <t> FORCE ROW LEVEL SECURITY;
  CREATE POLICY wallet_isolation ON <t>
      USING (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT)
      WITH CHECK (wallet_id = NULLIF(current_setting('app.wallet_id', true), '')::BIGINT);
  ```
  `NULLIF` matters: after a transaction that set the variable, Postgres reports it as
  `''`, not `NULL`. A table with global rows (`wallet_id` nullable: `assets`, later
  `prices`, `icons`) adds two policies, so a wallet transaction reads global rows but
  never writes them, and only a transaction without a wallet writes them:
  ```sql
  CREATE POLICY global_read ON <t> FOR SELECT USING (wallet_id IS NULL);
  CREATE POLICY global_write ON <t>
      USING (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL)
      WITH CHECK (wallet_id IS NULL AND NULLIF(current_setting('app.wallet_id', true), '') IS NULL);
  ```
  Who may write global rows (the system administrator role, integrations) is checked in
  code. Rules beyond isolation — "never deleted", owner-only operations — are enforced in
  the service, not by missing policies.
- Foreign keys check without RLS, so a key must carry the wallet. A wallet-scoped reference to an
  asset goes to `wallet_assets (wallet_id, asset_id)`, never to `assets (id)` alone; a catalogue extension
  (the face asset of a bond, the asset of a payment) goes to `assets (id, owner_id)`, so that asset is
  global or of the same owner. A column copied from
  another row (a posting's date, an item's source and time) is held equal by a composite foreign key
  that includes it. A null column switches a key off: where global rows must be checked too, the key uses
  the generated `owner_id` (`COALESCE(wallet_id, 0)`), not the nullable `wallet_id`.
- Tables without RLS: user accounts (`users`, `user_credentials`) and the wallet
  registry (`wallets`, `wallet_users`, `wallet_invites`, `access_tokens`; later other lookups that
  resolve a wallet before its context exists). Only their owning area (`management`, `access`) reads
  them, and every query filters explicitly by the caller's user, the current wallet, an invite's
  exact code or an access-token secret's exact hash.
- The app connects as one non-superuser role without `BYPASSRLS` that owns the schema;
  `FORCE` makes RLS apply to it too, and the server refuses to start with a privileged
  role (`RoleCheck`). A test asserts every table with `wallet_id`, except the registry,
  has RLS forced.
- Data access runs only inside the transaction helpers of `WalletStateQuill`:
  `inWallet` (sets `app.wallet_id` for the transaction via `set_config(..., true)`, from
  the `WalletContext` in the environment), `inNewWallet(wallet)` (sets it to a wallet
  being created, so its first rows — the system accounts — pass RLS; only
  `wallets.management`), `bySecret(secret)` (sets `app.hook_secret`, so the one import
  source with that secret is readable outside a wallet; only the public webhook ingest)
  and `global` (no variable: user accounts, the wallet registry,
  global reference data). Services never call Quill's `transaction` directly; this and
  the limit on `inNewWallet` are architecture rules. The helpers are not nested: an
  inner one shares the outer transaction and would change its wallet for the rest of it.
  Domain errors inside roll the transaction back and come out typed.
- The wallet registry is reached only from `wallets.management`; an architecture rule
  refuses dependencies on its queries and entities from other areas.
- Writes whose rule spans many rows (a folder tree: cycles, depth, positions) start with a
  transaction-scoped `pg_advisory_xact_lock` keyed on the wallet and the set they change,
  then read the rows and apply a pure rule; reads take no lock.
- Raw SQL returning several columns maps to a case class with matching column aliases
  (Quill wraps it in a subquery; tuples become `_1`, `_2`).
- Enums: `text` + `CHECK` constraint. Money: `NUMERIC` / `BigDecimal`, never
  `Double`. Timestamps: `timestamptz`.
- Migrations: Flyway, one folder per module (`db/migration/<module>`) with its own
  history table `schema_history_<module>`, run in module dependency order before the
  server serves. The connection pool needs at least 2 connections (Flyway takes two).
- Migration files are named `V<major>.<minor>.<n>__<name>.sql`: the release that will
  carry the pull request and a counter inside the module from 0, which is not the application's
  patch version. The name says what the file holds (`V0.2.1__budgets`). The release is the next minor after the latest tag for a `feat` or a breaking
  change (0.1 before the first release); for other types it is the one in the open release pull request, or the latest tag's
  line when none is open. Schema (tables, indexes, policies) and seeded reference data
  stay in separate files, one per dataset (`V0.1.0__wallets`, `V0.1.1__fiat_currencies`).
- A file in the latest release tag is frozen: never change, rename or remove it. A file that is
  not in it yet is edited in place when the change belongs to its topic; a change with a topic of
  its own gets the next file of the release (`V0.2.0__budgets`, `V0.2.1__plans`), so
  a module has one schema file per topic in a release; if the planned version moves to another
  minor, rename the unreleased files. `tools/check-migrations.mjs` checks this.
- The counter `<n>` starts at 0 in each release and continues from the highest file of that
  release the module has on current `main`, released or not: when `main` already has the
  unreleased `wallets/V0.2.0__market_prices_at.sql`, a new topic in `wallets` is
  `V0.2.1__<name>`, never a second `V0.2.0`; a module with no file of the release yet starts at
  `V0.2.0`. Two pull requests open at once may pick the same number: before merging, update the
  branch from `main` and rerun the check; the one that lands second takes the next free number.
- A local database that already applied an unreleased file refuses to start after the file is
  edited: recreate it. A change to a released table migrates the rows it already has.

## 6. HTTP

- `trait <X>Endpoints extends WalletStateEndpoints` (kernel trait: requires
  `endpoints` and brings the endpoint helpers, no import needed) with
  `object <X>Endpoints extends <X>Endpoints`: declarative
  `Endpoint(...)` values built with `.walletStateEndpoint("<Tag>")` (tag + decoding
  failures as 400 `{ error, message }`), domain errors via `.errors[...]` (§3), and
  `val endpoints: List[ApiOperation]` naming each one with the auth level of the route
  group that serves it (`createWallet.operation("createWallet", ApiLevel.User)`; names are
  unique and become the web client's method names and the MCP tool names). A read that is
  not a `GET` says so (`previewMapper.operation("previewMapper", ApiLevel.Wallet, readOnly =
  true)`); a read-only access token may call only reads. An admin operation that an assistant must
  not call is declared with `tool = false` (user roles and passwords). `ContractSpec` checks that each
  level matches its route group and pins the lists of admin tools and of admin operations that are
  not tools, so a new admin operation needs a decision.
- Every wallet-level endpoint and every admin tool has `.summary("…")` (one sentence) and
  `.description("…")` (a few sentences, written for an AI assistant: what it does, units and signs,
  where its ids come from, and for an admin tool what the change does to wallets); they become the MCP tool's title and description and appear in OpenAPI.
  `ContractSpec` fails without them.
- `<X>Routes(services) extends WalletStateRoutes, <X>Endpoints`: one line per route,
  `endpoint.implement(service.method)`, exposed as `publicRoutes` / `userRoutes` /
  `walletRoutes`; the mixed-in `endpoints` tell the server what to document.
- Each module is a class `<Module>Module extends WalletStateModule` (kernel trait: its
  migration folder, if it has tables, and the routes it builds; `system` is one too, for health
  and version) with a `layer` in its companion that builds
  the module's services and routes. Registration: the module becomes a field of
  `WalletStateServer` (placed in `modules` in dependency order, which is also the
  migration order), its `<Module>Module.layer` goes into `Main`'s `provide`, and its
  `<X>Endpoints.endpoints` into `ApiContract`. The server builds OpenAPI from its routes;
  the web client is built from `ApiContract` without starting the server, and a test
  checks the two lists match.
- API paths start with `/api` (`Endpoint(RoutePattern.POST / "api" / "wallets")`); the web
  container proxies only `/api` and `/version` to the server.
- Decimals (money, prices, rates) are encoded as JSON strings, never numbers; the web
  client generator rejects a raw `BigDecimal` schema.
- The server applies the auth middleware **once** per level, serves OpenAPI at
  `/api/docs/openapi.json` + Swagger UI at `/api/docs`, answers unknown routes with
  `RouteNotFound` and defects with `InternalError` + request id
  (`WalletStateServer`).
- Membership is re-checked for wallet-scoped requests (a token alone is not enough
  after removal from a wallet): the wallets module implements `auth.WalletAccess`.
- Admin routes (`adminRoutes`, paths under `/api/admin/...`, declared in the `admin`
  module) need the user's `Admin` role, re-checked on every request through `auth.AdminAccess` (implemented by `users`);
  without it the middleware answers `AdminRequired`. The role is never put in the token.
- Endpoints that issue or clear the session declare `.setsAuthCookie` (optional
  `X-Forwarded-Proto` input, `Set-Cookie` output); routes answer with
  `AuthCookies.withCookie(proto)(value, token)` (`HttpOnly`, `SameSite=Lax`, `Secure`
  when the header is `https`). Session tokens are never in a body; the one exception to a
  secret in a body is the access-token secret, returned once by `createAccessToken`.
- Access tokens (`wsat_…`) are accepted only by the MCP endpoint of their target (`/api/mcp` for a
  wallet, `/api/admin/mcp` for administration), resolved through the `auth` hook
  `AccessTokenResolver` (implemented by `wallets/access`), which has a method and a grant for each;
  the auth middleware never accepts them. A tool call runs through the API's own routes with a bearer
  JWT valid 60 seconds: `TokenType.Mcp` with the token's `WalletContext`, which `user` and `admin`
  routes refuse, or `TokenType.McpAdmin` with a `UserContext`, which only `admin` routes accept and
  only while the user has the `Admin` role.
- Request bodies use plain types. A `Validator[Body, Command]` in the module's `http/`
  (`Validator.field("username", _.username, Username.constraint)`, combined with
  `Validator(a, b, c)(Command.apply)`, zio-prelude `Validation`) turns the body into a
  valid command in the routes, reporting every invalid field at once as
  `ValidationFailed`. Paths: `Validator.nested("period", …)` reports `period.from`,
  `Validator.each("postings", …)` / `eachValue` report `postings[2].amount` / `tags[1]`
  (documented as `postings[].amount`); `Validator.unique("supportedAssets", …)` reports
  `Rule.Unique` on the later duplicate; kernel `Tags.validator` checks an entity's tags
  (`tags[i].key` / `tags[i].value`, at most 20, unique keys); `.ensure(field, rule)(body => …)` adds a rule over
  several fields (`Rule.Matches`, `Rule.Conflicts`, `Rule.NotBefore`), `.ensureZIO` one that needs an effect (a lookup; it
  makes an `EffectfulValidator` needing that environment). Kernel constraints:
  `Constraint.text`, `size` (lists), `range` (numbers, `Rule.Min` / `Rule.Max`),
  `optional`, `positive` / `negative` / `nonZero`, `oneOf`, every id's own
  (`AccountId.constraint`); `Validator.pass(_.folder)` takes a value as it is; `Rule.Unique` reports a
  repeated key in a list on the later duplicate. Keyed collections whose items carry
  per-item errors are sent as ordered lists (`[{ key, value }]`), not JSON objects, so
  error paths follow the order the client sent.
  State that only a transaction can decide (a taken name) stays a business error; the endpoint declares it with `.validates(validator)` (after
  `.errors[...]` for business errors), whose OpenAPI example lists every violation the
  fields can produce. Services take valid commands and declare only business errors.
- REST + JSON, camelCase. Updates are explicit operations or full replacements — no
  "absent vs null" PATCH semantics. Lists use two-way keyset pagination from the kernel
  (`common.paging`): query parameters `limit` and `cursor`; a `CursorKey[K]` codec for the
  list's sort key gives `Cursor.constraint[K]` (a `Cursor[K]` = key + direction, one opaque
  token); the query reads `limit + 1` rows past the key in the cursor's direction and
  `Page.of(rows, request)(key)` returns `Page[T] { items, next, prev }` (`Page.schema(name)`
  names the OpenAPI component). Filters are optional query parameters declared on the
  endpoint. A list or query that selects ledger entries takes the shared ledger filter
  (`LedgerFilterQuery` and `LedgerFilterValidation` in `wallets.api`) as a second
  `.query(...)` input beside the paging query, so its parameters stay flat; repeated
  parameters are `List[String]` fields. A tree the client needs whole (folders) is returned unpaged as a flat list in
  depth-first order, only when a hard limit bounds its size.

## 7. Configuration & wiring

- One config case class per module, zio-config, every value overridable by env var;
  secrets have no defaults.
- `Main` is `ZIO.serviceWithZIO[WalletStateServer](_.start).provide(<all layers>)`; each
  module exposes one layer, `<Module>Module.layer`. `Main`, `WalletStateServer` and
  `ApiContract` live in the root package, which no module may import.
- Startup order: config and layers → database role check → migrations → serve.

## 8. Tests

- **Domain**: unit and property tests (zio-test `Gen`), no DB.
- **Service**: real Postgres via **Testcontainers 2.x** — `testkit.TestPostgres`
  (one container per test JVM with the non-superuser role, migrations once — suites
  starting together wait for them —
  suites run in parallel, so DB tests use `@@ TestPostgres.isolated`, which gives each test
  the emptied database to itself); RLS is exercised (another wallet's rows are
  invisible, cross-wallet writes are refused, global rows are not writable from a wallet),
  and the server-side checks of tables without RLS are covered by API tests. New modules add their migration folder to `TestPostgres.Modules`.
- **HTTP**: thin contract tests per endpoint (statuses, error codes, auth) through
  `testkit.TestHttp`.
- **Contract**: a production contract change (endpoints, models, error codes) is reviewed
  in the generated web client: `sbt updateContract` regenerates it and codegen's tests fail
  while it is stale. How the kernel renders OpenAPI is pinned by
  `probe-openapi.snapshot.json`, built from the `testkit.probe` endpoints; it changes only
  with the kernel, the probe or zio-http. On a difference the test writes the actual
  document under `server/target/snapshots/` and names the `cp` that accepts it. A kernel
  feature that changes what OpenAPI renders gets a probe endpoint that uses it.
- Shared fixtures in `testkit`; `testkit.probe` is a test-only module exercising kernel
  helpers — never used by production code.
- Test names follow the spec scenario they verify. `ArchitectureSpec` enforces §1.
- `tools/check-build-guards.sh` (warnings/format fail the build) and
  `tools/check-image.sh` (multi-arch image builds) cover the build itself.

## 9. Style

- Compiler flags `-Werror -Wunused:all -Wvalue-discard`; scalafmt in CI.
- **Braces**, not significant indentation (`-no-indent`, scalafmt
  `rewrite.scala3.removeOptionalBraces = false`).
- Comments: only a non-obvious *why*; no references to specs, design docs or
  decision ids.
- No `Manager` / `Helper` / `Utils`. Logging is structured (request id, wallet id),
  never secrets, tokens, passwords or personal financial data.
