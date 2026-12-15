# project-scaffolding Specification

## Purpose

The foundation every server module relies on: a single-command build, configuration
from file and environment, Snowflake ids, typed API errors checked at compile time,
auth contexts for route levels, per-module migrations, tenant isolation enforced by
Row-Level Security, generated API documentation with contract snapshots, enforced
module boundaries, health endpoints, and a local run plus container image.

## Requirements

### Requirement: Single-command build and test
The repository SHALL build, format-check and test the server with one sbt command from
the repo root, on Scala 3.9 LTS and sbt 2, with no setup beyond the documented
prerequisites (JDK 25, sbt, Docker). Compiler warnings SHALL fail the build, and code
SHALL use braces syntax.

#### Scenario: Fresh clone builds and tests clean
- **WHEN** a contributor clones the repository and runs the documented build command
- **THEN** compilation, the scalafmt check and all server tests complete successfully

#### Scenario: A compiler warning fails the build
- **WHEN** server code introduces an unused import or a discarded non-Unit value
- **THEN** compilation fails

#### Scenario: Unformatted code fails the check
- **WHEN** a source file does not match the scalafmt configuration
- **THEN** the format check fails

### Requirement: Configuration from file and environment
The server SHALL read its configuration from HOCON with every value overridable by an
environment variable, ship local defaults for everything except secrets, and refuse to
start with a clear message when a required secret is missing.

#### Scenario: Environment overrides a default
- **WHEN** the server starts with `HTTP_PORT=9090`
- **THEN** it listens on port 9090

#### Scenario: Missing secret stops startup
- **WHEN** the server starts without `AUTH_TOKEN_SECRET`
- **THEN** startup fails with a message naming the missing setting, and no port is opened

### Requirement: Snowflake identifiers
The kernel SHALL generate entity ids as 64-bit Snowflake values — 1 sign bit, 42 bits of
milliseconds since 2026-01-01T00:00:00Z, 10 bits of node, 11 bits of sequence — from one
shared generator per process, with the node taken from configuration. Ids SHALL be
exposed as opaque types per entity, serialized in JSON and in path parameters as
decimal strings.

#### Scenario: Ids are unique and increasing
- **WHEN** many ids are generated, including concurrently and within the same millisecond
- **THEN** all ids are distinct and, in generation order of one generator, strictly increasing

#### Scenario: Clock moving backwards keeps ids increasing
- **WHEN** the clock reports a time earlier than the last generated id's time
- **THEN** the next id still uses the last time and is greater than the previous id

#### Scenario: Sequence overflow moves to the next millisecond
- **WHEN** more than 2048 ids are requested within one millisecond
- **THEN** the generator continues in the next millisecond with sequence 0 and ids stay increasing

#### Scenario: Node outside the valid range is rejected
- **WHEN** the configured node is negative or greater than 1023
- **THEN** startup fails with a message naming the node setting

#### Scenario: Ids of different entities cannot be mixed
- **WHEN** code passes an id of one entity where another entity's id is expected, or uses an id as a raw number
- **THEN** compilation fails

#### Scenario: Id travels as a string
- **WHEN** an entity with an id is returned in a response, or an id is given as a path parameter
- **THEN** the JSON value and the OpenAPI schema are strings of decimal digits, and a non-numeric path id is answered with a 400 error

### Requirement: Typed errors on the API
Each endpoint SHALL declare the domain errors its operation can return. An error's HTTP
status SHALL follow from its category (`NotFound` 404, `Forbidden` 403, `Conflict` 409,
`Invalid` 400), and its body SHALL be `{ error, message, details }` with the class name
as `error` and the error's fields as `details`.

#### Scenario: Declared error is returned with its status and body
- **WHEN** an operation fails with a declared `NotFound` error carrying an id
- **THEN** the response is 404 with `error` = the error's class name, its message, and `details` containing the id as a string

#### Scenario: Several errors with the same status on one endpoint
- **WHEN** an endpoint declares two different `Forbidden` errors and the operation returns either
- **THEN** each response is 403 with its own `error` code and details

### Requirement: Compile-time error contract
The errors an operation can return and the errors its endpoint declares SHALL match at
compile time, and every declared error SHALL have a category; violations SHALL be
compile errors, not runtime failures.

#### Scenario: Undeclared error does not compile
- **WHEN** an operation can fail with an error its endpoint does not declare
- **THEN** compilation fails

#### Scenario: Error without category does not compile
- **WHEN** an endpoint declares an error type that extends no category
- **THEN** compilation fails with a message naming the missing category

### Requirement: Validation errors
Request fields that break their rules SHALL be reported as one `ValidationFailed` error
(Invalid, 400) whose `details.fields` lists every invalid field of the request at once,
each with the field path and the rule it breaks: `kind` (`required`, `minLength`,
`maxLength`, `pattern`, `positive`, `negative`, `nonZero`, `oneOf`, `matches`) and the
rule's parameters. Paths name nested fields with dots and list elements with their index
(`postings[2].amount`); a rule over several fields is reported on one of them. Bodies are validated before the service runs, so services receive valid
values and declare only business errors. The OpenAPI example of an endpoint's
`ValidationFailed` SHALL list every violation its fields can produce.

#### Scenario: Every invalid field at once
- **WHEN** a request has two fields that break their rules
- **THEN** the response is `400` with `ValidationFailed` naming both fields and their rules

#### Scenario: Nested fields and list elements
- **WHEN** the amount of the third posting and the start of a nested period are invalid
- **THEN** `ValidationFailed` names `postings[2].amount` and `period.from`

#### Scenario: Possible violations are documented
- **WHEN** the OpenAPI document is generated
- **THEN** each validating endpoint's `ValidationFailed` example lists the rules of each of its fields

### Requirement: Uniform responses for non-domain failures
Malformed requests, unknown routes and unexpected failures SHALL be answered in the
same `{ error, message }` shape; malformed requests and unknown routes carry `details`
like any other error. An unexpected failure SHALL be logged once with its
cause and request id, and its response SHALL carry only a generic message and the
request id.

#### Scenario: Malformed body or parameter
- **WHEN** a request body is not valid JSON for the endpoint or a parameter cannot be decoded
- **THEN** the response is 400 with `error` = `InvalidRequest`, `details.reason` naming the decoding failure, and a message

#### Scenario: Unknown route
- **WHEN** a request targets a path no endpoint serves
- **THEN** the response is 404 with `error` = `RouteNotFound` and the method and path in `details`

#### Scenario: Unexpected failure hides internals
- **WHEN** a handler dies with an unexpected exception
- **THEN** the response is 500 with `error` = `InternalError`, a generic message and the request id, without stack trace or exception text, and the cause is logged with that request id

### Requirement: Request ids and structured logs
The server SHALL take a request id from the `X-Request-Id` header or generate one, return
it in the response header, and include it — together with the user and wallet ids when
known — in every log line of that request. Logs SHALL be JSON when the server runs from
its container image and human-readable console lines otherwise. Logs SHALL never
contain secrets, tokens, passwords or request bodies.

#### Scenario: JSON logs in the container
- **WHEN** the server runs from its container image
- **THEN** every log line is a JSON object including the request id field when present

#### Scenario: Console logs locally
- **WHEN** the server runs from sbt on a developer machine
- **THEN** log lines are plain console text

#### Scenario: Request id is propagated
- **WHEN** a request arrives with `X-Request-Id: abc`
- **THEN** the response has `X-Request-Id: abc` and the request's log lines carry `abc`

#### Scenario: Request id is generated
- **WHEN** a request arrives without `X-Request-Id`
- **THEN** the response has a newly generated `X-Request-Id`

### Requirement: Auth contexts for routes
Routes SHALL be registered at one of three levels — public, user, wallet — and the server
SHALL apply authentication once per level: a user route requires a valid token carrying a
`UserContext` or `WalletContext`, a wallet route requires a `WalletContext`. The token is
read from the auth cookie or a bearer `Authorization` header, and the resolved context is
provided to the handler through the ZIO environment.

#### Scenario: Public route needs no token
- **WHEN** a request without a token calls a public route
- **THEN** the handler runs

#### Scenario: Missing or invalid token
- **WHEN** a request to a user or wallet route has no token, an expired token or a token with a bad signature
- **THEN** the response is 401 with `error` = `NoToken`, `TokenExpired` or `InvalidToken` respectively, and the handler does not run

#### Scenario: User token on a wallet route
- **WHEN** a request with a valid token that carries no wallet calls a wallet route
- **THEN** the response is 401 with `error` = `WalletContextRequired`

#### Scenario: Valid context reaches the handler
- **WHEN** a request with a valid `WalletContext` token calls a wallet route
- **THEN** the handler sees that user and wallet in its environment

#### Scenario: Cookie and bearer are equivalent
- **WHEN** the same token is sent once as the auth cookie and once as a bearer header
- **THEN** both requests resolve the same context

### Requirement: Database migrations per module
On startup, before serving requests, the server SHALL apply Flyway migrations for each
module from its own folder (`db/migration/<module>`) with its own schema-history table,
in module dependency order.

#### Scenario: Empty database is migrated
- **WHEN** the server starts against an empty PostgreSQL 19 database
- **THEN** every module's migrations are applied, each module has its own history table, and the server starts serving

#### Scenario: Failed migration stops startup
- **WHEN** a migration fails
- **THEN** the server does not start serving and logs the failing module and migration

### Requirement: Tenant isolation in the database
Wallet-scoped tables SHALL be protected by Row-Level Security policies keyed on the
transaction's wallet (`app.wallet_id`), enforced also for the table owner. Wallet-scoped
data SHALL be accessible only inside the transaction helper that takes the wallet from
the caller's `WalletContext` and sets the variable for that transaction only. The server SHALL refuse to start when its database role is a
superuser or can bypass RLS.

#### Scenario: Another wallet's rows are invisible
- **WHEN** a wallet-scoped transaction for wallet A reads a table holding rows of wallets A and B
- **THEN** only wallet A's rows are returned

#### Scenario: Writing into another wallet is rejected
- **WHEN** a wallet-scoped transaction for wallet A inserts a row with wallet B
- **THEN** the database rejects the write

#### Scenario: No wallet set means no rows
- **WHEN** a wallet-scoped table is queried outside a wallet-scoped transaction
- **THEN** no rows are returned

#### Scenario: Wallet variable does not leak between transactions
- **WHEN** a pooled connection that served wallet A's transaction is reused for a transaction without a wallet
- **THEN** wallet A's rows are not visible

#### Scenario: Privileged database role is refused
- **WHEN** the server connects with a superuser role or a role with `BYPASSRLS`
- **THEN** startup fails with a message explaining that RLS would be bypassed

### Requirement: Generated API documentation
The server SHALL generate OpenAPI from all registered endpoints and serve it as JSON at
`/api/docs/openapi.json` and as Swagger UI at `/api/docs`. Each declared error SHALL
appear with its own schema (envelope plus its `details`) and an example derived from
the error type. An endpoint that validates its body SHALL document `ValidationFailed`
with an example that lists every violation its fields can produce. How the generator
renders endpoints SHALL be pinned by a committed snapshot of the OpenAPI document of a
stable set of test-only endpoints. Those endpoints SHALL exercise what the generator
produces for every endpoint: path and query parameters, request and response bodies,
typed ids, value types, enums, paged lists, declared errors, validation, the
invalid-request error and the auth cookie header. Changes to production endpoints SHALL
be explicit through the generated web client, not through a snapshot of the production
document.

#### Scenario: OpenAPI and Swagger UI are served
- **WHEN** `/api/docs/openapi.json` and `/api/docs` are requested
- **THEN** the OpenAPI JSON and the Swagger UI page are returned

#### Scenario: Errors are documented with examples
- **WHEN** an endpoint declares errors
- **THEN** its OpenAPI responses list each error under its status, each referencing its own schema, with an example whose `error` is the class name and whose message is the real message for the example values

#### Scenario: Validation is documented with every violation
- **WHEN** an endpoint validates its body
- **THEN** its `400` response has a `ValidationFailed` example that lists every field with every rule that field can break

#### Scenario: Contract change is detected
- **WHEN** the generator renders the test endpoints differently from the committed snapshot
- **THEN** the snapshot test fails showing the difference

#### Scenario: Production contract change is explicit
- **WHEN** a production endpoint, model or error changes
- **THEN** the change shows in the regenerated web client in the same diff, and the tests fail while the client is stale

### Requirement: Error codes in the contract
Error codes SHALL be part of the API contract: the generated web client SHALL list every
code the server can return, both the endpoints' declared errors and the codes common to
every request (authentication, invalid request, unknown route, internal error). Adding,
renaming or removing an error class SHALL change the generated client in the same diff, and
the stale-client test SHALL fail until it is regenerated.

#### Scenario: Renamed error is detected
- **WHEN** an error class is renamed without regenerating the web client
- **THEN** the stale-client test fails naming the generated errors file

### Requirement: Enforced module boundaries
The build SHALL fail when module boundaries or layering are violated: `common` depends on
no other server module; `auth` depends only on `common`; a bounded-context module uses
other bounded contexts only through their `api` packages; inside a module, `domain`
depends on neither HTTP, database nor JSON libraries.

#### Scenario: Import of another module's internals fails
- **WHEN** code in one bounded context imports a non-`api` class of another bounded context
- **THEN** the architecture test fails

#### Scenario: Use through the published api passes
- **WHEN** code in one bounded context uses another module's `api` package, `common` or `auth`
- **THEN** the architecture test passes

#### Scenario: Layering violation fails
- **WHEN** `common` imports a server module, `auth` imports a bounded context, or a `domain` package imports zio-http or Quill
- **THEN** the architecture test fails

### Requirement: Health and version endpoints
The server SHALL expose `GET /health/live` (liveness: 200 whenever the process can answer
HTTP), `GET /health/ready` (readiness: 200 when the database is reachable and migrations
have completed, 503 otherwise) and `GET /version` with the build version.

#### Scenario: Healthy server
- **WHEN** the server is running with a reachable, migrated database
- **THEN** `/health/live` and `/health/ready` answer 200 and `/version` returns the build version

#### Scenario: Database unreachable
- **WHEN** the database becomes unreachable
- **THEN** `/health/ready` answers 503 while `/health/live` still answers 200

### Requirement: Local run and container image
`docker compose up` SHALL start PostgreSQL 19 and the server so that the server becomes
healthy with no other setup; the database SHALL be initialised with a non-superuser
application role. The build SHALL produce a server image for `linux/amd64` and
`linux/arm64`. Images are published only by a release (see `build-and-release`); local and
pull-request builds publish nothing.

#### Scenario: Compose stack starts clean
- **WHEN** a contributor runs `docker compose up` on a machine with Docker and nothing else running
- **THEN** the `db` and `server` containers start, migrations are applied with the application role, and `/health/ready` answers 200

#### Scenario: Multi-arch image
- **WHEN** the image build task runs
- **THEN** a server image is produced for both `linux/amd64` and `linux/arm64`

#### Scenario: Images are published only for version tags
- **WHEN** a commit is built that is not a release, locally or in a pull request
- **THEN** no image is pushed; only a created release (`vX.Y.Z` tag) publishes images, tagged `X.Y.Z` and `latest`

### Requirement: RLS confines, the server authorizes
Row-Level Security SHALL only confine a transaction to its wallet's rows and SHALL NOT
decide who may act in a wallet. The server SHALL decide that before it creates a
`WalletContext`, and services SHALL trust the wallet in it. User accounts and the wallet
registry SHALL be guarded by the server, not by RLS.

#### Scenario: Every wallet-scoped table is protected
- **WHEN** the schema is inspected
- **THEN** every table with a `wallet_id` column, except the wallet registry, has RLS enabled and forced

#### Scenario: User and registry tables have no RLS
- **WHEN** the schema is inspected
- **THEN** `users`, `user_credentials`, `wallets` and `wallet_users` have no RLS

### Requirement: Migration files are versioned by release
A module's migration file SHALL be named `V<major>.<minor>.<n>__<name>.sql`, where `<major>.<minor>`
is the release it is planned for and `<n>` is a counter inside the module, independent of the
application's patch version. The first release is 0.1.0.

#### Scenario: File name outside the scheme
- **WHEN** a module's migration folder holds `V5__extra.sql`
- **THEN** the migration check fails and names the file and the expected form

#### Scenario: One version used twice
- **WHEN** a module's migration folder holds `V0.3.0__budgets.sql` and `V0.3.0__plans.sql`
- **THEN** the migration check fails and names both files

#### Scenario: Planned release is out of reach
- **GIVEN** the latest release is 0.2.0
- **WHEN** an unreleased file is named `V0.4.0__extra.sql`
- **THEN** the migration check fails, because the next release can only be 0.2.x, 0.3.0 or 1.0.0

#### Scenario: Release pull request carries another line
- **GIVEN** the release pull request sets the version to 0.3.0
- **WHEN** an unreleased file is named `V0.2.3__extra.sql`
- **THEN** the migration check fails and asks for a `V0.3.<n>` name

### Requirement: Released migrations are immutable
A migration file contained in the latest release tag SHALL NOT be changed, renamed or removed. A file
that is not contained in it MAY be. A new file SHALL have a higher version than every released file of
its module. The migration check SHALL run on every pull request and fail on a violation.

#### Scenario: Released file edited
- **GIVEN** `wallets/V0.2.1__fiat_currencies.sql` is contained in the latest release tag
- **WHEN** a pull request changes, renames or removes it
- **THEN** the migration check fails and names the file and the release

#### Scenario: Unreleased file edited
- **GIVEN** the latest release is 0.2.0 and `wallets/V0.3.0__budgets.sql` is on `main` but not in that release
- **WHEN** a pull request changes it
- **THEN** the migration check passes

#### Scenario: New file below a released one
- **GIVEN** the released `wallets` folder ends with `V0.2.2`
- **WHEN** a pull request adds `wallets/V0.2.1__late.sql`
- **THEN** the migration check fails, because released databases would refuse to start

#### Scenario: Release tags are missing
- **GIVEN** the release manifest names a released version
- **WHEN** the migration check runs in a checkout without release tags
- **THEN** it fails and says that the tags must be fetched

#### Scenario: Before the first release
- **GIVEN** the release manifest names no version yet, or it names 0.1.0 and the repository has no release tag (the release pull request of 0.1.0)
- **WHEN** the migration check runs
- **THEN** every file is unreleased and may be edited, and only `V0.1.<n>` names are accepted

### Requirement: Released databases are upgraded in place
The server SHALL upgrade a database created by an older release by applying the newer migrations at
startup, keeping its data. A database whose history does not match the server's released migrations
SHALL stop the startup with the failing module named; it must be recreated.

#### Scenario: Newer release on an older database
- **GIVEN** a database with a module's `V0.2.0` applied
- **WHEN** a server that also has `V0.2.1` and `V0.10.0` starts
- **THEN** it applies `V0.2.1` and then `V0.10.0`, and the rows written before stay

#### Scenario: Database with a foreign history
- **GIVEN** a database whose history holds version `1`
- **WHEN** the server starts
- **THEN** it does not start serving, applies nothing and logs the failing module

### Requirement: Asset references stay in the wallet
The database SHALL refuse a row of a wallet that refers to an asset the wallet has not enabled: postings, supported
assets of accounts, subject links, deposit terms and manual prices. It SHALL refuse enabling an asset that is neither
global nor the wallet's own. Disabling an asset SHALL NOT affect the rows that already refer to it.

#### Scenario: Another wallet's custom asset is enabled
- **GIVEN** wallet B has a custom asset
- **WHEN** a transaction of wallet A inserts a wallet asset for it, whatever scope the row states
- **THEN** the database refuses the row

#### Scenario: Reference to an asset that is not enabled
- **WHEN** a transaction of wallet A inserts a posting, a supported asset, a subject link, deposit terms or a manual price with an asset that is not a wallet asset of A
- **THEN** the database refuses the row

#### Scenario: Disabled asset keeps its rows
- **GIVEN** wallet A has postings in an asset
- **WHEN** a member disables the asset
- **THEN** the request succeeds and the postings stay
