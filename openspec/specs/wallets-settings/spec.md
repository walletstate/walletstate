# wallets-settings Specification

## Purpose

The wallet's own settings: its name, its one time zone (from a bundled list of canonical IANA zones) and its reporting currency, changed together on «Налаштування»; every date and time of the wallet is computed and shown in its zone.

## Requirements

### Requirement: Wallet zone
Every wallet SHALL have a `zone`: the time zone in which the wallet's dates are read. Instants
(entry and posting datetimes, prices, timestamps) are stored and sent in UTC and carry no zone
of their own. The wallet's zone decides every local date the server computes for the wallet:
the days of daily balances, the ledger filter's periods, the subject report's periods, the dates
of deposit accruals and holding payments, «today» for what is due, and the 12:00 local time of
recorded accruals and payments. No other table stores a zone.

A wallet zone SHALL be a **supported zone**: a canonical zone of the IANA time zone database —
a geographic `Area/Location` zone (`Europe/Kyiv`, `America/New_York`) or `Etc/UTC`. Old names
and other links (`Europe/Kiev`, `US/Eastern`, `UTC`, `GMT`), `Etc/GMT±N` zones, fixed offsets
(`+03:00`, `GMT+3`) and unknown names SHALL fail with `ValidationFailed` (Invalid, 400) naming
`zone`. Every supported zone is known to both the server and the database.

#### Scenario: Old name of a zone is refused
- **WHEN** a member puts the wallet with the zone `Europe/Kiev`, `US/Eastern`, `UTC` or `+03:00`
- **THEN** each response is `400` with `ValidationFailed` naming `zone`, and the zone does not change

#### Scenario: Canonical zone is accepted
- **WHEN** a member puts the wallet with the zone `Europe/Kyiv`
- **THEN** the response is `200` with `zone` `Europe/Kyiv`

#### Scenario: Days follow the wallet's zone
- **GIVEN** the wallet's zone is `Europe/Kyiv` and an entry at 2026-01-31T22:30Z
- **WHEN** a member reads the entries of `from=2026-02-01`
- **THEN** the entry is returned, because it is 1 February 00:30 in Kyiv

### Requirement: Supported zones
`GET /api/zones` (user route) SHALL return `{ zones, links }`: `zones` the supported zones as
ids sorted by id, and `links` a map from each old name or link of the IANA database that points
to a supported zone to that zone (`"Europe/Kiev": "Europe/Kyiv"`, `"UTC": "Etc/UTC"`). `links`
only helps a client map a name it already has (such as the browser's zone); the API still
refuses those names.

#### Scenario: List of zones
- **WHEN** a signed-in user reads `GET /api/zones`
- **THEN** `zones` contains `Europe/Kyiv` and `Etc/UTC` and contains neither `Europe/Kiev` nor `UTC`, and `links` maps `Europe/Kiev` to `Europe/Kyiv`

### Requirement: Update the current wallet
`PUT /api/wallets/current` (wallet route) SHALL take `{ name, zone, displayAsset }` — every
changeable field of the wallet, `displayAsset` an `AssetId` or null (left out means null) — replace them on the
current wallet and return the `Wallet` with `200`. `name` follows the wallet name rule
(`wallets-membership`), `zone` the wallet zone rule, and `displayAsset` the reporting currency
rule (`wallets-wallet-assets`). Invalid fields SHALL be reported together as `ValidationFailed`;
nothing changes when any field is refused.

Changing the zone SHALL NOT change stored data: entries keep their instants and recorded
accruals and payments stay as they are; dates the server computes (days, periods, schedules,
what is due) follow the new zone from then on.

Authorization: any member of the current wallet; a `name` different from the wallet's current one
only from its Owner, otherwise the whole update SHALL be refused with `NotWalletOwner`. Declared errors: `ValidationFailed` (Invalid,
400) for `name` and `zone`; `NotWalletOwner` (Forbidden, 403); `DisplayAssetNotEnabled` (Conflict, 409).

#### Scenario: Member renames the wallet and moves it to another zone
- **GIVEN** the wallet «Домашній» in `Europe/Kyiv` with an entry at 2026-03-05T23:30Z
- **WHEN** its Owner puts the name «Сімейний», the zone `Europe/Lisbon` and the same reporting currency
- **THEN** the response is `200` with the new name and zone, the entry keeps its instant, and «Операції» shows it on 5 March at 23:30 instead of 6 March at 01:30

#### Scenario: Invalid fields are reported together
- **WHEN** a member puts a blank name and the zone `Europe/Kiev`
- **THEN** the response is `400` with `ValidationFailed` naming `name` and `zone`, and the wallet is unchanged

#### Scenario: Member cannot rename the wallet
- **GIVEN** the wallet «Домашній» in `Europe/Kyiv`
- **WHEN** a member who is not its Owner puts the name «Сімейний» and the zone `Europe/Lisbon`
- **THEN** the response is `403` with `NotWalletOwner`, and neither the name nor the zone changes

#### Scenario: Member changes the zone and keeps the name
- **GIVEN** the wallet «Домашній» in `Europe/Kyiv`
- **WHEN** a member who is not its Owner puts the name «Домашній» and the zone `Europe/Lisbon`
- **THEN** the response is `200` with the zone `Europe/Lisbon`

### Requirement: Wallet settings screen
«Налаштування» (`/settings`, a form page) SHALL show a form of the current wallet, per the
approved mockups (`design/wallet-settings/`), saved together with «Зберегти» through
`PUT /api/wallets/current`:
- «Назва»: the wallet's name; read-only for a member who is not the Owner, with a hint that only the Owner renames the wallet;
- «Часовий пояс»: a searchable choice of the supported zones, each shown with its current UTC
  offset («Europe/Kyiv · UTC+02:00»);
- «Валюта звітності»: the reporting currency, picked from the active wallet assets or «Не
  вибрано» (moved here from «Активи»).

Saving a different zone first asks to confirm, explaining that dates in lists, reports, deposits
and payments will be counted in the new zone. «Зберегти» is enabled only when something changed.
A save confirms with a toast and updates the wallet's name in the switcher; server errors are
shown by code on their fields. After `NotWalletOwner` the form takes the wallet's current name and keeps the
other edits. Below the form, the card «Спільний доступ» invites other people (`wallets-membership`). The page works on wide and phone layouts.

#### Scenario: Member changes the wallet's zone
- **WHEN** a member opens «Налаштування», picks «Europe/Lisbon» in «Часовий пояс», saves and confirms
- **THEN** a toast confirms it, the choice shows Europe/Lisbon after a reload, and «Операції» shows times in Lisbon

#### Scenario: Member picks the reporting currency
- **WHEN** a member picks UAH in «Валюта звітності» on «Налаштування» and saves
- **THEN** a toast confirms it, the choice shows UAH after a reload, and «Рахунки» shows the net worth in UAH

#### Scenario: Member sees the name read-only
- **WHEN** a member who is not the Owner opens «Налаштування»
- **THEN** «Назва» cannot be edited and says that only the Owner renames the wallet, and the zone and the reporting currency can be changed and saved

### Requirement: Times in the wallet's zone in the web app
Every date and time of wallet data the web app shows or takes SHALL be in the current wallet's
zone, whatever the browser's zone: entry and register times and their grouping by day, dates in
forms (entries, prices, deposits, payments), the account page's balance date, the subject page's
periods and the ledger filter's periods. Pages without a wallet (sign-in, profile,
administration) show times in the browser's zone.

#### Scenario: Browser in another zone
- **GIVEN** the wallet's zone is `Europe/Kyiv`, the browser's zone is `Europe/Lisbon`, and an entry at 2026-03-05T23:30Z
- **WHEN** a member opens «Операції»
- **THEN** the entry is under 6 March at 01:30, and «Нова операція» defaults to now in Kyiv
