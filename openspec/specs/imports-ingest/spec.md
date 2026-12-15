# imports-ingest Specification

## Purpose

Ingest in the `imports` module, shared by every ingest kind: sources that bind a mapper and a commit mode, deliveries stored as received, items with their drafts and statuses, dedup by a key each source configures (a field, a combination of fields, or a hash of the row or the payload), committing drafts as entries through `wallets.api` automatically or after review, and re-mapping stored items, with the sources tab and source page in the web app.

## Requirements

### Requirement: Manage sources
A wallet SHALL keep **sources** ([domain-model.md](../../project/architecture/domain-model.md#imports-imports)):
`id`, `kind` (`Webhook`; fixed at creation), `name` (1–64 characters, trimmed, unique in the
wallet case-insensitively), `mapper` (a mapper of the wallet), `dedup` (how an item's dedup key is built, see «Dedup
key»), `commitMode` (`Auto` | `Review`), `isActive`, `updatedBy` (the member who last created or saved it) and `updatedAt`. A wallet SHALL
have at most 20 sources. A source is read with `pending` (its number of `Pending` items), `counts` (its items per status, only the
statuses with at least one item) and `lastDeliveryAt` (none before the first delivery), and with the settings of its kind
(`imports-webhook`).

Endpoints (wallet routes, tag `Imports`):

| Method & path | Body | Success |
| --- | --- | --- |
| `GET /api/imports/sources` | — | `200` sources sorted by name |
| `POST /api/imports/sources` | `SourceData` with `kind` | `201` the source |
| `GET /api/imports/sources/{sourceId}` | — | `200` the source |
| `PUT /api/imports/sources/{sourceId}` | `SourceData` | `200` the source |
| `DELETE /api/imports/sources/{sourceId}` | — | `204` |

`SourceData` = `{ name, mapper, dedup, commitMode, isActive }`. Saving a source makes the caller its
`updatedBy`. Deleting removes the source with its deliveries and items and is allowed only while
none of its items is `Committing` or `Committed`.

Declared errors:
- body rules (name) → `ValidationFailed` (Invalid) with the field path;
- `SourceNotFound(source)` (NotFound) — an id not in the wallet;
- `SourceNameTaken(name)` (Conflict);
- `SourceLimitReached(limit)` (Conflict) — the 21st source;
- `SourceMapperNotFound(mapper)` (NotFound) — a mapper not in the wallet;
- `SourceDedupFieldInvalid(field)` (Invalid) — a dedup field the mapper does not have, or a `Field` key on a `DateTime` field;
- `SourceHasEntries(source)` (Conflict) — delete of a source with committing or committed items.

Authorization: any member of the current wallet; ids of other wallets are not found.

#### Scenario: Member creates a webhook source
- **GIVEN** W has the mapper «Monobank»
- **WHEN** a member posts a source «Mono Black» of kind `Webhook` with that mapper, the dedup key `Field id` and `commitMode` `Auto`
- **THEN** the response is `201` with the source, `isActive` true, `pending` 0, no `counts`, no `lastDeliveryAt`, and the member as `updatedBy`

#### Scenario: Dedup field the mapper does not have
- **WHEN** a member saves a source over «Monobank» with the dedup key `Field txId`
- **THEN** the response is `400` `SourceDedupFieldInvalid` naming `txId`

#### Scenario: Mapper of another wallet
- **WHEN** a member of W creates a source with a mapper id of wallet X
- **THEN** the response is `404` `SourceMapperNotFound`

#### Scenario: Name taken
- **GIVEN** W has a source «Mono Black»
- **WHEN** a member creates a source «mono black»
- **THEN** the response is `409` `SourceNameTaken`

#### Scenario: Source with entries cannot be deleted
- **GIVEN** the source «Mono Black» has committed items
- **WHEN** a member deletes it
- **THEN** the response is `409` `SourceHasEntries` and the source stays; deactivating it is allowed

#### Scenario: Unused source is deleted with its history
- **GIVEN** a source whose items are all skipped or discarded
- **WHEN** a member deletes it
- **THEN** the response is `204` and its deliveries and items are gone

### Requirement: Store deliveries as received
Every payload a source accepts SHALL be stored as a **delivery**: `id`, `source`, `receivedAt`,
the payload text exactly as received (at most 1 MiB), and a `problem` when the payload could not
be processed: `TooLarge` (over 1 MiB: the payload is not kept), or `Unreadable(reason)` (the
mapper's extraction failed on the whole payload; see `imports-mappers`). A delivery is then
**processed** with the source's mapper: every extracted row becomes one item of the delivery.

Endpoints:

| Method & path | Query | Success |
| --- | --- | --- |
| `GET /api/imports/sources/{sourceId}/deliveries` | `limit`, `cursor` | `200` page of deliveries, newest first, each with its counts of items per status |
| `GET /api/imports/deliveries/{deliveryId}/payload` | — | `200` `{ payload }` (null for `TooLarge`) |

Declared errors: `SourceNotFound`, `DeliveryNotFound(delivery)` (NotFound), `ValidationFailed`
(paging parameters).

#### Scenario: Unreadable delivery is kept
- **GIVEN** a source with a `Json` mapper
- **WHEN** it receives `<html>`
- **THEN** a delivery with the problem `Unreadable` and the payload `<html>` is stored, with no items

#### Scenario: Raw payload is shown as received
- **WHEN** a member reads the payload of a delivery
- **THEN** it is the exact text the source received

### Requirement: Items and their statuses
Each item SHALL have `id`, `delivery`, `index` (the row's index in the delivery), `receivedAt`,
`dedupKey` (when the row has one), the row's field values and field problems, and either its
**draft** (as the mapper preview shows it) or its skip reason, the draft's ledger problems, a
`status` and, when committed, the `entry` it produced. Statuses:

- `Pending` — mapped to a draft without ledger problems, waiting to be committed;
- `Committing` — claimed for writing; the ledger's answer has not been recorded yet;
- `Committed` — written as `entry`;
- `Discarded` — a member decided not to write it;
- `Duplicate` — the source already has a `Pending`, `Committing`, `Committed` or `Discarded` item
  with the same dedup key;
- `Skipped` — the row was skipped by the mapper, or it has no dedup key (`MissingValue` naming
  `dedup`); the reason is kept;
- `Failed` — the draft has ledger problems, found when mapped or when the write refused it.

Processing a row SHALL give: the mapper's skip or no dedup key → `Skipped`; a draft with ledger problems →
`Failed`; otherwise a duplicate dedup key → `Duplicate`; otherwise `Pending`. An item's entry is
the only link between an entry and the import; the entry itself carries no import data, and
deleting the entry later leaves the item `Committed`.

`GET /api/imports/sources/{sourceId}/items` — query `status` (repeatable; none = all), `limit`,
`cursor` — returns `200` a page of items newest first (by `receivedAt`, then `index`). Declared
errors: `SourceNotFound`, `ValidationFailed`.

#### Scenario: A delivery of three rows
- **GIVEN** a `Review` source whose mapper resolves two rows and skips the third with `AccountUnresolved`
- **WHEN** a delivery of these three rows is processed
- **THEN** the delivery has two `Pending` items and one `Skipped` item with the reason and value

#### Scenario: Ledger problem fails the item
- **GIVEN** the mapper drafts a USD row on an account that supports only UAH
- **WHEN** the row is processed
- **THEN** the item is `Failed` with `AssetNotSupported` and nothing is written

### Requirement: Dedup key
A source's `dedup` SHALL say how each row's **dedup key** is built; it is required:

- `Field { field }` — the value of one `Text` or `Number` field of the mapper, as text;
- `Fields { fields }` — 2 to 5 distinct fields of any type, the key their values in order as a
  JSON array (an absent value is `null`);
- `RowHash` — `sha256:` and the hex SHA-256 of the row's field values (every field, by name, as a
  JSON object);
- `PayloadHash` — `sha256:` and the hex SHA-256 of the delivery's payload, then `#` and the row's
  index.

A row whose key fields are all absent has no key. Changing `dedup` or the mapper applies to items
processed from then on; existing items keep their keys.

#### Scenario: Key from one field
- **GIVEN** the dedup key `Field id`
- **WHEN** the Monobank item `Zx1` is processed
- **THEN** its dedup key is `Zx1`

#### Scenario: Key from a combination
- **GIVEN** a CSV source with the dedup key `Fields [date, amount, description]`
- **WHEN** a row of 10.12.2026 14:05, −1250.50, «Сільпо» is processed
- **THEN** its key is the JSON array of these three values

#### Scenario: Row without the key field
- **GIVEN** the dedup key `Field id` and a row without `id`
- **WHEN** it is processed
- **THEN** the item is `Skipped` with `MissingValue` naming `dedup`

#### Scenario: Payload hash keeps rows of one delivery apart
- **GIVEN** the dedup key `PayloadHash`
- **WHEN** a delivery of two identical rows is processed, and then the same payload again
- **THEN** the first delivery gives two items with different keys and the second two `Duplicate` items

### Requirement: Dedup by key
A dedup key SHALL be written at most once per source: at most one item per `(wallet, source,
dedupKey)` is `Pending`, `Committing`, `Committed` or `Discarded`, enforced by the database, also for
deliveries processed at the same time. Items of other sources and of other wallets never count.

#### Scenario: Redelivery writes nothing
- **GIVEN** an `Auto` source has committed the item with key `Zx1`
- **WHEN** the same payload is delivered again
- **THEN** the new item is `Duplicate` and the wallet has no new entry

#### Scenario: Discarded item stays discarded
- **GIVEN** a member discarded the item `Zx1`
- **WHEN** `Zx1` is delivered again
- **THEN** the new item is `Duplicate`

#### Scenario: Same key in another source
- **GIVEN** the source «Mono Black» has committed `Zx1`
- **WHEN** the source «Mono White» receives an item `Zx1`
- **THEN** it is processed normally

### Requirement: Commit modes
After processing a delivery, an `Auto` source SHALL commit its `Pending` items in row order, each
as one entry written as the source's `updatedBy`; a `Review` source SHALL leave them `Pending`.
Each item is committed on its own (see «Journal apart from the ledger»): an item whose write is
refused becomes `Failed` with the problems and the others are still committed.

#### Scenario: Auto source writes on arrival
- **GIVEN** an `Auto` source «Mono Black» with the Monobank mapper, last saved by member M
- **WHEN** it receives the Monobank statement item `Zx1` of −810.74 UAH at Сільпо
- **THEN** the item is `Committed`, and the wallet has a `Spending` entry with Mono Black −810.74 UAH and Groceries +810.74 UAH, written by M

#### Scenario: Review source waits
- **WHEN** a `Review` source receives the same item
- **THEN** the item is `Pending`, the source's `pending` is 1, and the wallet has no new entry

### Requirement: Journal apart from the ledger
`imports` SHALL keep its journal (sources, deliveries, items) in its own transactions and SHALL
reach the ledger only through `wallets.api` calls that each run in the ledger's own transaction.
No transaction SHALL write both journal and ledger rows. To commit an item, it is claimed as
`Committing`, written to the ledger, then marked `Committed` with the entry or `Failed`. An item
that is no longer `Pending` is not claimed.

#### Scenario: Delivery is kept when the ledger refuses
- **GIVEN** an `Auto` source whose draft names an account retired after the mapping check
- **WHEN** the delivery is processed
- **THEN** the delivery and its item are stored, the item is `Failed` with `AccountRetired`, and the ledger has no entry

#### Scenario: Two members commit the same item
- **WHEN** two members commit the same pending item at the same time
- **THEN** one entry is written and the item is `Committed` once

#### Scenario: Interrupted commit is visible
- **GIVEN** the server stopped after the ledger wrote an item's entry and before the item was marked
- **WHEN** a member opens the source
- **THEN** the item shows «Записується» and can be discarded

### Requirement: Review pending items
Members SHALL commit or discard a source's pending items:

| Method & path | Body | Success |
| --- | --- | --- |
| `POST /api/imports/sources/{sourceId}/commit` | `{ items?: ItemId[] }` | `200` the items after the commit |
| `POST /api/imports/sources/{sourceId}/discard` | `{ items?: ItemId[] }` | `200` the items after the discard |

`items` names 1–500 items of the source; without it, every `Pending` item of the source is
taken. Commit writes each item's stored draft (what the member reviewed) as an entry written by
the caller, in row order, each on its own; a refused write makes that item `Failed`. Discard
makes `Pending` and `Committing` items `Discarded` (a stuck `Committing` item is discarded after a
member has checked the ledger).

Declared errors: `SourceNotFound`; `ValidationFailed` (more than 500 items, or an empty list);
`ItemsNotFound(items)` (NotFound) — ids not of this source; `ItemsNotPending(items)` (Conflict) —
named items that are not `Pending`, nothing done.

#### Scenario: Commit selected items
- **GIVEN** a `Review` source with pending items A and B
- **WHEN** a member commits `[A]`
- **THEN** A is `Committed` with its entry, written by that member, and B stays `Pending`

#### Scenario: Commit all pending
- **WHEN** a member commits without `items`
- **THEN** every pending item of the source is committed

#### Scenario: Item already committed
- **GIVEN** A is `Committed`
- **WHEN** a member commits `[A, B]`
- **THEN** the response is `409` `ItemsNotPending` naming A and B stays `Pending`

#### Scenario: Write refused at commit
- **GIVEN** a pending item drafted to an account that has since been retired
- **WHEN** a member commits it
- **THEN** the item is `Failed` with `AccountRetired` and the other items are committed

### Requirement: Re-map items
`POST /api/imports/sources/{sourceId}/remap` SHALL map the source's `Skipped`, `Failed`,
`Duplicate` and `Pending` items again from their stored deliveries with the source's current
mapper, lookups and accounts, and SHALL re-process its `Unreadable` deliveries. Each item is
processed again as on arrival, except that a resulting `Pending` item stays `Pending` in both
modes, so a member reviews what changed. `Committed` and `Discarded` items are left unchanged.
The response is `200` with the counts of items per status after re-mapping.

Declared errors: `SourceNotFound`.

#### Scenario: Fixed lookup rescues a skipped item
- **GIVEN** an item skipped with `AccountUnresolved` «xyz», then «xyz» is added to «Mono cards»
- **WHEN** a member re-maps the source
- **THEN** the item is `Pending` with its draft

#### Scenario: Committed items are not touched
- **GIVEN** the source has committed items
- **WHEN** a member re-maps it
- **THEN** those items keep their status and entries, and no entry is changed

### Requirement: Ingest isolation in the database
`import_sources`, `import_deliveries` and `import_items` SHALL be wallet-scoped with RLS forced
(`wallet_isolation`), so a wallet transaction reads and writes only its own sources, deliveries
and items. Entry ids on items are logical references to the `wallets` module with no foreign key.

#### Scenario: Other wallets' items are invisible
- **GIVEN** wallet X has a source with items
- **WHEN** a query in W's transaction reads every item without a filter
- **THEN** X's items are not returned

### Requirement: Sources tab
«Імпорт» SHALL open on the tab «Джерела» (`/imports`): the wallet's sources by name with their
kind («Вебхук»), mapper, mode («Автоматично» / «Перегляд»), the number of pending items when
there are any, the last delivery time in the wallet's zone, and «Вимкнено» for an inactive source,
with «Нове джерело» and an empty state offering it. A row opens the source page. Layout per
`design/imports-webhook/`.

#### Scenario: Empty wallet
- **WHEN** a member opens «Імпорт» in a wallet without sources
- **THEN** «Джерела» shows «Джерел ще немає» with «Нове джерело»

#### Scenario: Pending count
- **GIVEN** «Mono Black» has 3 pending items
- **WHEN** a member opens «Джерела»
- **THEN** its row shows 3 pending

### Requirement: Source page
The source page (`/imports/sources/new`, `/imports/sources/:sourceId`) SHALL edit the name, the
mapper (picked from the wallet's mappers), the dedup key («Поле», «Кілька полів», «Хеш рядка»,
«Хеш доставки»; field pickers offer the mapper's fields; a new source starts with «Хеш рядка»; a
change warns that existing items keep their keys), the mode and «Активне»; saving shows a toast; deleting
asks for confirmation and shows `SourceHasEntries` as a message suggesting deactivating it.
A saved source's page SHALL also show:

- **items**: a table of date and time, description, dedup key, the draft's amount on its account,
  counterpart and status, filtered by status (all, or one status; it opens on «Очікують» when
  there are pending items). A skipped item shows its reason, a failed one its problems, and a
  committed one links to its entry. Pending items can be selected for «Записати» or «Відхилити»
  (the selected ones, or all pending ones). The result is shown and the list refreshed;
- **«Перемапити»** with confirmation, then a toast with the counts;
- **deliveries**: time, counts per status and problem, each opening its raw payload.

On the phone layout the items and deliveries are tabs below the settings.

#### Scenario: Member reviews a pending item
- **GIVEN** «Mono Black» in `Review` has one pending item «Сільпо» −810,74 ₴ → Groceries
- **WHEN** a member opens the source, selects the item and presses «Записати»
- **THEN** the item shows «Записано» with a link to its entry, and the register of Mono Black shows the entry

#### Scenario: Member discards all pending
- **WHEN** a member presses «Відхилити всі» and confirms
- **THEN** every pending item shows «Відхилено»

#### Scenario: Skipped item explains itself
- **WHEN** a member filters by «Пропущено»
- **THEN** a skipped item shows «Рахунок не знайдено: xyz»

#### Scenario: Raw payload
- **WHEN** a member opens a delivery
- **THEN** the raw payload is shown as received, formatted when it is JSON

### Requirement: Items share their delivery's source and time
Every stored item SHALL have the source and the receiving time of its delivery, and the database SHALL refuse an item
with another one.

#### Scenario: Item with another source or time
- **WHEN** an item is inserted with a source or a receiving time other than its delivery's
- **THEN** the database refuses the row

#### Scenario: Source removed
- **WHEN** a source is removed
- **THEN** its deliveries and their items are removed with it

### Requirement: Merge a written entry with its pair
After an item is marked `Committed`, on arrival or by a member, `imports` SHALL ask the ledger to merge
its entry with the one unambiguous partner (`wallets-unsorted`), provided the partner is also the entry
of an item of the wallet. The merge runs in the ledger's own transaction. Items are not changed by a
merge or its undo: both stay `Committed` with their entries and dedup keys. A merge that fails SHALL
leave the items committed and the pair proposed.

#### Scenario: Redelivery after a merge
- **GIVEN** the items `Zx1` and `Zx2` were written and their entries merged
- **WHEN** the bank delivers `Zx2` again
- **THEN** the new item is `Duplicate`, and the wallet still has the one transfer

#### Scenario: Member commits both halves
- **GIVEN** a `Review` source with the two halves of a transfer pending
- **WHEN** a member commits both
- **THEN** both items are `Committed`, and the wallet has one transfer written by that member

#### Scenario: Halves from two sources
- **GIVEN** the sources «Mono Black» and «Mono White», each receiving one card
- **WHEN** each receives its half of one transfer
- **THEN** the halves are merged

#### Scenario: Merge fails
- **GIVEN** an item was written and the merge of its entry fails unexpectedly
- **WHEN** the delivery is finished
- **THEN** the hook has answered `200`, the item is `Committed`, and the pair is proposed in the queue
