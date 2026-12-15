# wallets-tags Specification

## Purpose

Tag discovery in the `wallets` module: the keys a wallet uses on accounts, subjects, entries and postings, each with its values and counts, from the entities' own `jsonb` tags; the shared tag filter parameters used by the entries list and the account register; and the tag suggestions in tag inputs and the tag filter control of the web app.

## Requirements

### Requirement: List tags
`GET /api/tags` (wallet route) SHALL return the tags the current wallet uses as a list of
`{ key, values }`, keys sorted, each key's distinct values as `{ value, count }` sorted by value
(both by code point after the stored trimming); `count` is the number of tagged entities in the
scan carrying that pair. The optional `entity` query parameter (`Account` | `Subject` | `Entry` |
`Posting`) limits the scan to one tagged kind; without it the result is the union over all
four, deduplicated. `Account` covers every tree (accounts and categories), active and retired;
`Subject` covers active and retired subjects; `Entry` and `Posting` cover the current version of
every entry that is not deleted. Tags are those stored on the entities
([domain-model.md](../../../../project/architecture/domain-model.md#conventions)): key→value
pairs, both 1–50 characters, unique keys per entity.

An `entity` that is not one of the four kinds SHALL be `400`. A wallet with no tags SHALL get
an empty list.

Authorization: any member of the current wallet. Declared errors: none.

#### Scenario: Keys with their values for one kind
- **GIVEN** wallet W has accounts tagged `bank=mono` and `bank=privat`, and one tagged `type=crypto`
- **WHEN** a member reads `GET /api/tags?entity=Account`
- **THEN** the response is `[{ key: "bank", values: [{ value: "mono", count: 1 }, { value: "privat", count: 1 }] }, { key: "type", values: [{ value: "crypto", count: 1 }] }]`

#### Scenario: Kinds do not mix
- **GIVEN** an account tagged `project=alpha` and an entry tagged `project=beta`
- **WHEN** a member reads `GET /api/tags?entity=Account`
- **THEN** `project` has only `alpha`, with count 1

#### Scenario: No entity unions all kinds
- **GIVEN** an account tagged `bank=mono`, a subject tagged `city=kyiv`, an entry tagged `trip=lviv` and a posting tagged `trip=odesa`
- **WHEN** a member reads `GET /api/tags`
- **THEN** the response has `bank` [mono], `city` [kyiv] and `trip` [lviv, odesa], each with count 1

#### Scenario: Old versions and deleted entries do not count
- **GIVEN** an entry tagged `trip=lviv` was updated to `trip=odesa`, and another entry tagged `trip=kyiv` was deleted
- **WHEN** a member reads `GET /api/tags?entity=Entry`
- **THEN** `trip` has only `odesa`

#### Scenario: Retired accounts still count
- **GIVEN** a retired account tagged `bank=old`
- **WHEN** a member reads `GET /api/tags?entity=Account`
- **THEN** `bank` includes `old`

#### Scenario: Another wallet's tags are not listed
- **GIVEN** wallet X has an account tagged `only=x`
- **WHEN** a member of W reads `GET /api/tags`
- **THEN** the response has no key `only`

#### Scenario: Invalid kind
- **WHEN** a member reads `GET /api/tags?entity=Asset`
- **THEN** the response is `400`

### Requirement: Tag filter parameters
The tag filter on the ledger (see `wallets-ledger-filter`) SHALL be the repeated query parameter
`tag`, each value `key` or `key=value`, split at the first `=`. `key` alone matches any value of
that key; with a value only that value. Both are compared after trimming, exactly
(case-sensitive), as the tags are stored. A blank key or value, or one longer than 50 characters,
SHALL fail with `ValidationFailed` (Invalid, 400) naming `tag`.

#### Scenario: Value without key
- **WHEN** a member reads `GET /api/entries?tag==mono`
- **THEN** the response is `400` with `ValidationFailed` naming `tag`

### Requirement: Tag suggestions in the tag input
Every tag input of the web app (account, category and subject dialogs; the entry dialog's
entry tags and, on «Розширена», each posting's tags) SHALL suggest from `GET /api/tags` for its
kind: while the draft has no `=`, the keys that contain the typed text, keys not yet on the
entity first and each with a few of its values as a hint; after `=`, the values of that key
that contain the text after it, each with its count. Choosing a key
fills `key=`, choosing a value adds the tag. Free text is still accepted, the list is loaded
once per dialog, and a failed load leaves the input working without suggestions.

#### Scenario: Value suggestions after the key
- **GIVEN** the wallet's accounts use `bank=mono` and `bank=privat`
- **WHEN** a member types `bank=p` in the account dialog's «Теги»
- **THEN** «privat» is suggested, and choosing it adds the tag `bank=privat`

#### Scenario: Suggestions do not block a new tag
- **WHEN** a member types `trip=lviv`, which the wallet has never used, and presses Enter
- **THEN** the tag `trip=lviv` is added

### Requirement: Tag filter control
The web app SHALL offer one tag filter control (`ws-tag-filter`) on the screens that filter by
tag alone: a «Тег» button that opens a key field (keys containing the typed text) and the key's
values with «Будь-яке» first (a key-only filter), fed by `GET /api/tags` for the screen's kinds —
a popover on wide layouts, a bottom sheet with «Готово» on the phone — and, while a filter is on,
a removable chip `key=value` (or `key` alone). The filter is part of the URL (`?tag=key` or
`?tag=key=value`), so it survives reload and can be shared. With no tags in the wallet the picker
says so. «Операції» and the account register filter by tag through the «Теги» section of the
filter panel instead (see `wallets-ledger-filter`), with the same key and value picker. A tag
shown on a row or page of a filtered screen, or on the entry page, applies that tag as a filter
of the screen it belongs to.

#### Scenario: Filter from a tag on the entry page
- **WHEN** a member clicks the tag `trip=lviv` on an entry page
- **THEN** «Операції» opens filtered by `trip=lviv` and the URL has `?tag=trip=lviv`
