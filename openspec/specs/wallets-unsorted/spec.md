# wallets-unsorted Specification

## Purpose

The review queue of the `wallets` module over the system `Unsorted` account: the entries still balanced against it, the pairs of entries that are two halves of one own-account transfer, merging them by a member or automatically after an import, and undoing a merge, with the page «Нерозібране» in the web app.

## Requirements

### Requirement: Unsorted queue
`GET /api/unsorted` SHALL return the current wallet's entries that have a posting on the system
`Unsorted` account, newest first, as a two-way keyset page (`limit` 1–100, default 50; `cursor`) of
entries, whatever wrote them. `GET /api/unsorted/summary` SHALL return `{ entries, balances }`: their
number and the balance of `Unsorted` per asset (zero balances left out). Both are for any member of
the wallet. Declared errors: `ValidationFailed` (paging parameters).

#### Scenario: Every entry on Unsorted is listed
- **GIVEN** an imported entry, an entry written by hand with a posting on `Unsorted`, and a spending on Groceries
- **WHEN** a member reads the queue and the summary
- **THEN** the queue has the first two, newest first, and the summary counts 2 entries

#### Scenario: Completed entry leaves the queue
- **GIVEN** an entry «Mono Black» −500 UAH against `Unsorted`
- **WHEN** a member updates it to «Mono Black» −500 UAH and Groceries +500 UAH
- **THEN** it is no longer in the queue and the balance of `Unsorted` is lower by 500 UAH

#### Scenario: Other wallets are not seen
- **WHEN** a member of W reads the queue while wallet X has entries on its `Unsorted`
- **THEN** only W's entries are returned and counted

### Requirement: Halves and pairs
A **half** SHALL be an entry with exactly one posting on `Unsorted` and at least one on an `Asset` or
`Liability` account, that is not itself a merged transfer. Two halves SHALL be a **pair** when their
`Unsorted` postings are in one asset with exactly opposite amounts, no `Asset` or `Liability` account
is in both, and together they have at most 102 postings. The half with the positive `Unsorted` amount
(money left its account) is the **outgoing** one, the other the **incoming** one.

#### Scenario: Card to card
- **GIVEN** «Mono Black» −500 UAH / `Unsorted` +500 UAH and «Mono White» +500 UAH / `Unsorted` −500 UAH
- **WHEN** they are compared
- **THEN** they are a pair, the entry of «Mono Black» being the outgoing half

#### Scenario: Purchase and its cancellation on one card
- **GIVEN** «Mono Black» −300 UAH and «Mono Black» +300 UAH, both against `Unsorted`
- **WHEN** they are compared
- **THEN** they are not a pair

#### Scenario: Different amounts or assets
- **GIVEN** an outgoing half of 1 005 UAH, and incoming halves of 1 000 UAH and of 1 005 USD
- **WHEN** they are compared
- **THEN** none of them is a pair

### Requirement: Proposed pairs
`GET /api/unsorted/pairs` SHALL return up to 50 pairs `{ outgoing, incoming }` (entries) whose dates
are at most 3 days (72 hours) apart and which were not dismissed, the newest outgoing half first, then
the closest in time. A half with several possible partners SHALL be in a pair with each.

#### Scenario: Halves a day apart
- **GIVEN** an outgoing half of 2 000 UAH on 10 December and its incoming half on 11 December
- **WHEN** a member reads the pairs
- **THEN** the pair is proposed

#### Scenario: Halves too far apart
- **GIVEN** halves that cancel, 73 hours apart
- **WHEN** a member reads the pairs
- **THEN** they are not proposed, and a member can still merge them

#### Scenario: Two possible partners
- **GIVEN** one outgoing half of 500 UAH and two incoming halves of 500 UAH on other cards the same day
- **WHEN** a member reads the pairs
- **THEN** both pairs are proposed, the closer one first

### Requirement: Merge a pair
`POST /api/unsorted/merges` with `{ outgoing: { entry, version }, incoming: { entry, version } }` SHALL
merge a pair into one entry, atomically, and return it (`201`). The dates may be any distance apart,
and a dismissed pair may be merged. Declared errors: `EntryNotFound` (NotFound),
`EntryVersionConflict` (Conflict), and `UnsortedPairInvalid` (Conflict) when the two entries are not a
pair in that order. After an error nothing is changed.

#### Scenario: Member merges a proposed pair
- **GIVEN** the pair «Mono Black» −500 UAH at 14:05 and «Mono White» +500 UAH at 14:06, both at version 1
- **WHEN** a member merges it
- **THEN** the response is `201` with the first entry at version 2, and the queue has neither entry

#### Scenario: Balances of the cards stay
- **WHEN** a pair of 500 UAH is merged
- **THEN** the balances of «Mono Black», «Mono White» and `Unsorted` are the same as before

#### Scenario: Stale version
- **GIVEN** the incoming half was edited to version 2
- **WHEN** a member merges the pair with its version 1
- **THEN** the response is `409` with `EntryVersionConflict`, and both entries are unchanged

#### Scenario: Not a pair
- **WHEN** a member merges halves of 500 and 600 UAH
- **THEN** the response is `409` with `UnsortedPairInvalid`, and both entries are unchanged

#### Scenario: Entry of another wallet
- **WHEN** a member of W merges a half of W with an entry of wallet X
- **THEN** the response is `404` with `EntryNotFound`

#### Scenario: Two members merge the same pair
- **WHEN** two members merge one pair at the same time
- **THEN** one transfer is written and the other request fails with a declared error

### Requirement: Merged entry
Merging SHALL write a new version of the outgoing entry with kind `Transfer`, its own date, its
description (the incoming one's when it has none), the tags of both (the outgoing value wins for a
shared key; at most 20, the outgoing ones first), and the postings of the outgoing then of the incoming
entry as they were, without the two on `Unsorted`. The incoming entry SHALL be deleted as any entry is,
its history kept. Retired accounts and subjects already in the halves do not prevent a merge.

#### Scenario: Plain transfer
- **GIVEN** the outgoing «На білу картку» «Mono Black» −500 UAH and the incoming «З чорної картки» «Mono White» +500 UAH
- **WHEN** they are merged
- **THEN** the entry is the `Transfer` «На білу картку» at the outgoing time with «Mono Black» −500 UAH and «Mono White» +500 UAH, and its history holds version 1 as imported

#### Scenario: Fee on one half is kept
- **GIVEN** an outgoing half «Mono Black» −1 000, `Unsorted` +1 000, «Mono Black» −5, «Комісії» +5 UAH, and an incoming half «Mono White» +1 000 UAH
- **WHEN** they are merged
- **THEN** the transfer has «Mono Black» −1 000, «Mono Black» −5, «Комісії» +5 and «Mono White» +1 000 UAH

### Requirement: Dismiss a pair
`POST /api/unsorted/dismissals` with `{ outgoing, incoming }` (entry ids) SHALL stop proposing that pair
and merging it automatically (`204`); dismissing it again changes nothing. Each half can still be
proposed with other partners. Declared errors: `EntryNotFound`, `UnsortedPairInvalid`.

#### Scenario: Member dismisses a coincidence
- **GIVEN** a proposed pair of a purchase and a friend's payment of the same amount
- **WHEN** a member dismisses it
- **THEN** it is no longer proposed, and both entries stay in the queue

#### Scenario: A dismissal outlives another merge of one of its halves
- **GIVEN** the pair of A and B was dismissed, and B was then merged with C and that merge undone
- **WHEN** a member reads the pairs
- **THEN** A and B are not proposed

### Requirement: Automatic merge of an unambiguous pair
After an import writes an entry (`imports-ingest`), the server SHALL merge it with its partner without a
member when they are a pair at most 10 minutes apart by their dates, both were written by an import and
are still at version 1, the pair was not dismissed, and within 10 minutes of either half there is no
other half it would make a pair with. Otherwise nothing is merged. The merge is written as the author
of the imported entry and marked automatic.

#### Scenario: Both halves arrive by webhook
- **GIVEN** an `Auto` source has written «Mono Black» −500 UAH at 14:05:10
- **WHEN** «Mono White» +500 UAH at 14:05:11 arrives
- **THEN** the wallet has one `Transfer` of 500 UAH from «Mono Black» to «Mono White», marked automatic, and an empty queue

#### Scenario: Halves arrive in the other order, late
- **GIVEN** the incoming half of 14:05:11 was written
- **WHEN** the outgoing half of 14:05:10 is delivered an hour later
- **THEN** they are merged

#### Scenario: Two candidates
- **GIVEN** incoming halves of 500 UAH on «Mono White» at 14:04 and on «Privat» at 14:06
- **WHEN** the outgoing half «Mono Black» −500 UAH at 14:05 arrives
- **THEN** nothing is merged and both pairs are proposed

#### Scenario: Eleven minutes apart
- **WHEN** the two halves are 11 minutes apart
- **THEN** they are not merged and the pair is proposed

#### Scenario: Edited or hand-written half
- **GIVEN** a half whose description a member has edited, or one a member wrote by hand
- **WHEN** its other half is imported
- **THEN** they are not merged and the pair is proposed

### Requirement: Merged transfers
`GET /api/unsorted/merges` SHALL return the merges of the wallet, the latest first, as a two-way keyset
page (`limit` 1–100, default 50; `cursor`) of `{ entry, absorbed, automatic, mergedBy, mergedAt }`:
the merged transfer as it is now, the id of the incoming entry, and who merged them and when. With
`of=<entry id>` it SHALL return only the merge that entry was a half of, if any. A merge is gone once
it is undone or its transfer is deleted. Declared errors: `ValidationFailed`.

#### Scenario: Automatic merges can be reviewed
- **GIVEN** a pair merged automatically today and one merged by a member yesterday
- **WHEN** a member reads the merges
- **THEN** both are listed, the automatic one first and marked so

#### Scenario: Found by the absorbed entry
- **WHEN** a member reads the merges `of` the incoming entry's id
- **THEN** the one merge is returned with the transfer it became part of

### Requirement: Undo a merge
`POST /api/unsorted/merges/{entryId}/undo` with `{ version }` (the transfer's current one) SHALL restore
both halves, atomically, and return `200` `{ outgoing, incoming }`: each with its own id, a new version
and its contents from before the merge. Later changes to the transfer stay only in its history, and the
pair becomes dismissed. Declared errors: `UnsortedMergeNotFound` (NotFound: not a merged transfer of the
wallet), `EntryVersionConflict`.

#### Scenario: Wrong automatic merge is undone
- **GIVEN** an automatic merge of entries A (version 1) and B (version 1) into A at version 2
- **WHEN** a member undoes it with version 2
- **THEN** A is at version 3 and B at version 3 (its version 2 is the deletion), both as imported, both in the queue, and the pair is neither proposed nor merged again

#### Scenario: Transfer edited after the merge
- **GIVEN** a merged transfer at version 2 whose description a member changed, making version 3
- **WHEN** a member undoes the merge with version 3
- **THEN** A has its contents from before the merge at version 4, and version 3 is in its history

#### Scenario: An account retired since
- **GIVEN** «Mono White» was retired after the merge
- **WHEN** a member undoes the merge
- **THEN** both halves are restored

#### Scenario: Entry that is not a merge
- **WHEN** a member undoes an ordinary transfer
- **THEN** the response is `404` with `UnsortedMergeNotFound`

### Requirement: Unsorted isolation in the database
`entry_merges` and `unsorted_dismissals` SHALL be wallet-scoped with Row-Level Security forced
(`wallet_isolation`), and SHALL refer only to entries of the same wallet.

#### Scenario: Other wallets' merges are invisible
- **GIVEN** wallet X has a merge and a dismissed pair
- **WHEN** a transaction for wallet W selects from both tables without a filter
- **THEN** no row of X is returned, and inserting a row for X is refused

### Requirement: Unsorted page
The page «Нерозібране» (`/entries/unsorted`) SHALL show the balance of `Unsorted` per asset, the
proposed pairs, the queue and the merged transfers, per `design/unsorted/`. A pair shows both halves
with account, time, description and amount, with «Об'єднати» and «Не пара». A queue entry opens its
page and offers «Завершити». Errors are shown by code; `EntryVersionConflict` reloads the page's data.

#### Scenario: Member merges a proposed pair
- **GIVEN** a proposed pair of 2 000 UAH from «Mono Black» to «Mono White»
- **WHEN** a member presses «Об'єднати»
- **THEN** a toast confirms the transfer with «Скасувати», and the pair and both entries leave the page

#### Scenario: Member says it is not a pair
- **WHEN** a member presses «Не пара»
- **THEN** the pair disappears and both entries stay in the queue

#### Scenario: Everything is sorted
- **WHEN** a member opens the page with nothing on `Unsorted`
- **THEN** the empty state says that everything is sorted

#### Scenario: Merged transfers
- **WHEN** a member opens the merged transfers
- **THEN** each shows its accounts, amount and time, the automatic ones are marked «автоматично», and each offers «Роз'єднати»

### Requirement: Merge chosen entries
On «Нерозібране» a member SHALL be able to select two queue entries and merge them when they are a pair;
otherwise the action is disabled with the reason.

#### Scenario: Halves five days apart
- **GIVEN** two halves that cancel, five days apart, so not proposed
- **WHEN** a member selects both and presses «Об'єднати»
- **THEN** they become one transfer

#### Scenario: Amounts do not cancel
- **WHEN** a member selects halves of 500 and 600 UAH
- **THEN** «Об'єднати» is disabled and the page says that the amounts do not cancel

### Requirement: Link to the queue
«Операції» SHALL link to «Нерозібране» with the number of entries in the queue while there are any.

#### Scenario: Count on «Операції»
- **GIVEN** 7 entries on `Unsorted`
- **WHEN** a member opens «Операції»
- **THEN** the link «Нерозібране» shows 7 and opens the queue
