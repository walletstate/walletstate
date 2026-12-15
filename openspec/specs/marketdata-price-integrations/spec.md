# marketdata-price-integrations Specification

## Purpose

Built-in daily jobs of the `marketdata` module that load market prices of global assets from outside sources (NBU exchange rates, CoinGecko, Inzhur) or compute them (accrued coupon of bonds), with a per-job asset mapping, a run history and manual runs for a date or a range, managed by administrators.

## Requirements

### Requirement: Price jobs
The `marketdata` module SHALL have a fixed set of price jobs, defined in code and identified by a
`PriceJobKey`; there is no create or delete. Every job loads, for each **date** it is asked for,
one price per asset it covers and writes them as global market prices through `wallets.api`
(`MarketPrices.upsert`, idempotent by `(base, quote, at)`). A price of date D SHALL have `at` =
the start of D in the market-data zone (`MARKETDATA_ZONE`, default `Europe/Kyiv`). The jobs are:

| Key | Name | Covers | Price | Mapping | Dates |
| --- | --- | --- | --- | --- | --- |
| `NbuRates` | «Курси НБУ» | every active global `Fiat` asset with an `iso4217` identifier that the NBU publishes, except UAH | currency → UAH, the NBU rate per one unit | none | any past date, today |
| `CoinGecko` | «Криптовалюти (CoinGecko)» | mapped assets | coin → USD | asset + CoinGecko coin id | the last 365 days, today |
| `Inzhur` | «Фонди Inzhur» | mapped assets | fund → UAH, the fund's NAV | asset + Inzhur slug | today only |
| `BondAccrual` | «ОВДП: накопичений купон» | mapped assets | bond → its face asset (see **Bond accrual**) | asset | any date |

UAH and USD are the active global assets whose `iso4217` identifier is `UAH` and `USD`. A job
writes nothing for an asset the source has no price for on that date; it reports it as a problem
of the run.

#### Scenario: NBU rates for today
- **GIVEN** active global currencies USD, EUR and UAH with their `iso4217` identifiers, and the NBU publishes 45.1173 for USD and 52.4011 for EUR on 2 December 2026
- **WHEN** the `NbuRates` job runs for 2 December 2026
- **THEN** the market prices USD → UAH 45.1173 and EUR → UAH 52.4011 at 2026-12-02T00:00+02:00 exist, and no price is written for UAH

#### Scenario: Currency the NBU does not publish
- **GIVEN** an active global currency with `iso4217: XYZ` that the NBU does not publish
- **WHEN** the `NbuRates` job runs
- **THEN** no price is written for it and the run reports no problem for it

#### Scenario: Crypto in USD
- **GIVEN** the `CoinGecko` job maps BTC to `bitcoin`, and CoinGecko returns 45 061 USD for it
- **WHEN** the job runs for today
- **THEN** a market price BTC → USD 45 061 at the start of today exists

#### Scenario: Inzhur fund NAV
- **GIVEN** the `Inzhur` job maps the global fund «Inzhur REIT» to `inzhur-reit`, whose `navUAH` is 11.6407
- **WHEN** the job runs
- **THEN** a market price «Inzhur REIT» → UAH 11.6407 at the start of today exists

#### Scenario: Running again changes nothing
- **WHEN** a job runs twice for the same date with the same source data
- **THEN** the second run writes the same prices and no duplicates exist

### Requirement: Bond accrual
For a bond with terms ([domain-model.md](../../../../project/architecture/domain-model.md#bondterms))
and a date D with `issuedOn` ≤ D ≤ `maturesOn`, the price SHALL be `faceValue` plus the accrued
coupon: with P the latest coupon date before D (or `issuedOn` when there is none) and N the first
coupon date on or after D, accrued = coupon(N) × (D − P) / (N − P) in days; on a coupon date
itself the coupon is fully accrued, and after the last coupon date accrued is 0. The value SHALL be
kept to 8 decimal places, rounded half-up, in the face asset. Outside `issuedOn`–`maturesOn` no
price is written and no problem reported. A mapped asset without terms or no longer a global `Bond`
SHALL be a problem of the run.

In every job with a mapping, a mapped asset that has been retired SHALL be skipped without a
problem: an administrator retires the assets a deployment does not use.

#### Scenario: Halfway through a coupon period
- **GIVEN** a global bond with face value 1 000 UAH, issued on 2026-01-10, coupons of 81 UAH on 2026-07-10 and 2027-01-10 (maturity)
- **WHEN** the `BondAccrual` job runs for 2026-10-09 (91 of 184 days after 2026-07-10)
- **THEN** the price bond → UAH at 2026-10-09T00:00+03:00 is 1 040.05978261

#### Scenario: On a coupon date
- **WHEN** the job runs for 2026-07-10 for that bond
- **THEN** the price is 1 081

#### Scenario: Bond without terms
- **GIVEN** the job maps a global bond that has no terms
- **WHEN** the job runs
- **THEN** no price is written for it and the run lists the problem «no bond terms» for that asset

### Requirement: Job asset mapping
Jobs with a mapping (`CoinGecko`, `Inzhur`, `BondAccrual`) SHALL keep their own list of
`{ asset, key }`: `asset` an active global asset, `key` the asset's id in the source (1–128
characters after trimming; required for `CoinGecko` and `Inzhur`, absent for `BondAccrual`). An
asset appears at most once per job and a key at most once per job. Each job takes assets of one type:
`CoinGecko` `Crypto`, `Inzhur` `Fund`, `BondAccrual` `Bond`; a key sent to `BondAccrual` is ignored. The mapping is stored in `marketdata` only and is never part of an asset, so no
wallet can see it.

Admin routes (users with the `Admin` role) SHALL manage it:
`GET /api/admin/price-jobs/{job}/assets` lists the mapping with each asset's ticker, name and
type, ordered by ticker; `POST /api/admin/price-jobs/{job}/assets` with `{ asset, key }` adds one
(`201`); `PUT /api/admin/price-jobs/{job}/assets/{assetId}` with `{ key }` changes the key
(`200`); `DELETE /api/admin/price-jobs/{job}/assets/{assetId}` removes it (`204`). Removing a
mapping leaves the prices already written.

Declared errors: `ValidationFailed` (Invalid, 400) naming `key`; `PriceJobNotFound` (NotFound,
404, an unknown job key); `PriceJobHasNoMapping` (Conflict, 409, `NbuRates`);
`PriceJobAssetInvalid` (Conflict, 409, the asset is missing, custom, retired or of the wrong type);
`PriceJobAssetTaken` (Conflict, 409, the asset or the key is already in the job's mapping, naming
which); `PriceJobAssetNotFound` (NotFound, 404, the asset is not in the mapping). A caller without
the `Admin` role gets `403`.

#### Scenario: Admin maps a coin
- **WHEN** an admin posts `{ asset: TON, key: "the-open-network" }` to the `CoinGecko` mapping
- **THEN** the response is `201`, and the next run of the job writes a TON → USD price

#### Scenario: Key required
- **WHEN** an admin posts `{ asset: TON }` without a key to the `CoinGecko` mapping
- **THEN** the response is `400` with `ValidationFailed` naming `key`

#### Scenario: Duplicate key
- **GIVEN** BTC is mapped to `bitcoin`
- **WHEN** an admin maps another asset to `bitcoin` in the same job
- **THEN** the response is `409` with `PriceJobAssetTaken` naming `key`

#### Scenario: NBU has no mapping
- **WHEN** an admin posts to `/api/admin/price-jobs/NbuRates/assets`
- **THEN** the response is `409` with `PriceJobHasNoMapping`

#### Scenario: Custom asset
- **WHEN** an admin maps a custom asset of some wallet
- **THEN** the response is `409` with `PriceJobAssetInvalid`

#### Scenario: Members cannot see the mapping
- **GIVEN** BTC is mapped to `bitcoin` in the `CoinGecko` job
- **WHEN** a member reads BTC in the catalogue or searches it for `bitcoin`
- **THEN** BTC carries no `coingecko` identifier, and the search does not find it by `bitcoin`

### Requirement: Seeded CoinGecko mapping
A new database SHALL have the `CoinGecko` job's mapping filled with the 100 seeded cryptocurrencies
and their CoinGecko ids, written by a migration with the other reference data. The seeded assets carry
no `coingecko` identifier. Admins change the mapping like any other.

#### Scenario: Fresh deployment
- **GIVEN** a new database
- **WHEN** an admin lists the `CoinGecko` job's assets
- **THEN** it has the 100 seeded cryptocurrencies with their ids (BTC → `bitcoin`), and none of them has a `coingecko` identifier

### Requirement: Schedule
Each job SHALL run once a day for the current date at 03:00 in the market-data zone (trigger
`Schedule`). After a start, a job with no run for today that began after today's 03:00 SHALL run at
once. Past days missed while the server was down are not loaded automatically. With several server
instances, at most one runs a job at a time (a database lock). The scheduler can be switched off by
`MARKETDATA_SCHEDULER_ENABLED=false`; manual runs work either way.

#### Scenario: Daily run
- **WHEN** it is 03:00 in Kyiv
- **THEN** every job starts a run for that date with trigger `Schedule`

#### Scenario: Started after the hour
- **GIVEN** the server was down from 02:00 to 09:00
- **WHEN** it starts at 09:00
- **THEN** every job runs for today at once, and nothing is loaded for earlier missed days

### Requirement: Runs
Every run SHALL be recorded with `id`, `job`, `trigger` (`Schedule` | `Manual`), the user who
started a manual run, `from` and `to` dates, `startedAt`, `finishedAt`, `status` (`Running`,
`Succeeded`, `PartlyFailed`, `Failed`), the number of prices written and up to 100 problems
`{ asset?, date?, message }` (asset and date when the problem is about one). A run is `Failed`
when it wrote nothing because of an error, `PartlyFailed` when it wrote prices but has problems,
otherwise `Succeeded`. A job SHALL have at most one `Running` run. A run that the server
stops SHALL be marked `Failed` with the problem «interrupted» as it stops; a run left `Running` by
a server that could not do so (no heartbeat for 2 minutes) SHALL be marked the same way when the
server starts and before the job is started again. An interrupted run does not count as today's run
for the catch-up after a start.

Source requests SHALL be spaced at least the job's interval apart (NBU 1 s, CoinGecko 2.5 s,
Inzhur 1 s); a `429` or `5xx` answer is retried up to 3 times with growing pauses, and an answer
that cannot be read fails the date or the asset it was for, not the whole run.

Admin routes:
- `GET /api/admin/price-jobs` lists every job: key, whether it has a mapping and with a key,
  whether it takes a range and how far back (`historyDays`, null for unlimited, 0 for today only),
  the next scheduled run and the last run; the response also carries `today`, the current date in
  the market-data zone, which the run dialog uses as its default and limit.
- `GET /api/admin/price-jobs/{job}/runs?cursor=&limit=` pages its runs, newest first (`limit`
  1–100, default 20).
- `GET /api/admin/price-runs/{runId}` returns one run with its problems.
- `POST /api/admin/price-jobs/{job}/runs` with `{ from, to }` (dates; both default to today) starts
  a manual run in the background and returns it as `Running` (`202`).

Validation of a manual run: `from` ≤ `to` ≤ today, at most 366 days, and `from` not earlier than
the job's history allows (`ValidationFailed` naming the field); a range (`from` ≠ `to`) or a past
date for a job that loads only today is `PriceJobRangeUnsupported` (Conflict, 409); a job that is
running is `PriceJobRunning` (Conflict, 409); an unknown job or run is `PriceJobNotFound` /
`PriceRunNotFound` (NotFound, 404). A caller without the `Admin` role gets `403`.

#### Scenario: Partly failed run
- **GIVEN** the `CoinGecko` mapping has BTC → `bitcoin` and XYZ → `no-such-coin`
- **WHEN** the job runs and CoinGecko has no price for `no-such-coin`
- **THEN** the BTC price is written, and the run is `PartlyFailed` with 1 price written and a problem naming XYZ

#### Scenario: Source down
- **WHEN** the NBU answers `503` to every attempt during a run
- **THEN** no price is written, the run is `Failed` with the problem, and wallets keep converting with the prices they had

#### Scenario: Admin loads a missed range
- **WHEN** an admin posts `{ from: 2026-11-01, to: 2026-11-30 }` to the `NbuRates` runs
- **THEN** the response is `202` with a `Running` manual run, and once it finishes the NBU rates of every day in November exist

#### Scenario: Range on a today-only job
- **WHEN** an admin posts `{ from: 2026-11-01, to: 2026-11-30 }` to the `Inzhur` runs
- **THEN** the response is `409` with `PriceJobRangeUnsupported`

#### Scenario: Too far back for CoinGecko
- **WHEN** an admin posts a `from` 400 days ago to the `CoinGecko` runs
- **THEN** the response is `400` with `ValidationFailed` naming `from`

#### Scenario: Job already running
- **GIVEN** the `CoinGecko` job is running
- **WHEN** an admin starts it again
- **THEN** the response is `409` with `PriceJobRunning`

#### Scenario: Server stopped during a run
- **GIVEN** a `CoinGecko` run is `Running`
- **WHEN** the server stops and starts again 20 seconds later
- **THEN** that run is `Failed` with the problem «interrupted», and the catch-up runs the job for today

#### Scenario: Retired asset in a mapping
- **GIVEN** the `CoinGecko` mapping has BTC and a retired coin
- **WHEN** the job runs
- **THEN** the BTC price is written, nothing is written for the retired coin, and the run is `Succeeded`

#### Scenario: Interrupted run
- **GIVEN** the server stopped during a run
- **WHEN** it starts again
- **THEN** that run is `Failed` with the problem «interrupted», and the job can be started

### Requirement: Price jobs admin page
The web app SHALL have an admin page «Ціни з джерел» (route `/admin/price-jobs`, an item of the
admin side bar, see `design/price-jobs/`) listing the jobs: name, last run (status chip, time,
prices written), next run and «Запустити». A job page (`/admin/price-jobs/:job`) SHALL show the run
history (trigger, dates, started, duration, status, prices written) with «Показати ще», a run's
problems when it is opened, «Запустити» and, for jobs with a mapping, the section «Активи» with
«Додати актив» (a dialog with a global-asset picker limited to the job's types and, where the job
has keys, the field «Ключ у джерелі»), editing the key and removing an asset. The run dialog SHALL
offer one date, or a range for jobs that take one, within the job's history, defaulting to today.
While a run of the shown job is `Running` the page SHALL refresh it every 5 seconds until it
finishes. The pages SHALL have loading, empty («Ще не було запусків», «Активів ще немає») and error
states, on wide and phone layouts.

#### Scenario: Admin sees the jobs
- **WHEN** an admin opens «Адміністрування → Ціни з джерел»
- **THEN** the four jobs are listed with their last run and next run

#### Scenario: Admin runs a range
- **WHEN** an admin opens «Курси НБУ», presses «Запустити», chooses «Проміжок» from 1 to 30 November and confirms
- **THEN** a `Running` run appears at the top of the history and changes to its final status without reloading the page

#### Scenario: Today-only job
- **WHEN** an admin presses «Запустити» on «Фонди Inzhur»
- **THEN** the dialog offers only today

#### Scenario: Admin maps a fund
- **WHEN** an admin opens «Фонди Inzhur», presses «Додати актив», picks «Inzhur REIT», types `inzhur-reit` and saves
- **THEN** the asset appears in «Активи» with its key

#### Scenario: Taken key on the field
- **WHEN** an admin saves a mapping whose key the job already has
- **THEN** the dialog stays open with «Цей ключ уже має інший актив» on «Ключ у джерелі»

#### Scenario: Problems of a run
- **WHEN** an admin opens a `PartlyFailed` run
- **THEN** its problems are listed with the asset's ticker, the date and the message
