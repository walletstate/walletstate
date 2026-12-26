# dashboards — delta

## MODIFIED Requirements

### Requirement: Card types
`content` SHALL be one of the types below, told apart by its field `type`. An unknown `type` is a
malformed body (`InvalidRequest`, 400). The one other value is `Unsupported`, the placeholder of a stored
card (**Cards this version cannot read**); it is never stored.

| `type` | Settings |
| --- | --- |
| `NetWorth` | `accounts`, `folders`; `currencies`: 0–3 distinct asset ids, none meaning the wallet's reporting currency; `prices` |
| `Balances` | `accounts`, `folders`; `currency`: an optional asset id to value the lines in |
| `IncomeExpenses` | `filter` (**Saved ledger filter of a card**); `compare`: `Previous` or `None`; `currency`: an optional asset id, none meaning each asset on its own |
| `TopCategories` | `filter`; `side`: `Expenses` or `Income`; `groupBy`: `Categories` or `Folders`; `limit`: 3–10; `currency`: as of `IncomeExpenses`; `view`: optional, `Bars` or `Pie`, none meaning `Bars`; with `Pie` the `limit` is 3–8 |
| `Entries` | `filter`, whose period is optional; `limit`: 3–20 |
| `Unsorted` | none |
| `UpcomingPayments` | `subjects`, `folders`; `days`: `30`, `90`, `180` or `365`; `limit`: 3–20 |
| `NetWorthTrend` | `accounts`, `folders`; `period`, or `from` and `to`, by the rules of the ledger filter, one of them required; `step`; `currency`; `prices` |
| `IncomeExpensesTrend` | `filter`; `show`: `Both`, `Expenses` or `Income`; `step`; `currency` |
| `Allocation` | `accounts`, `folders`; `groupBy`: `Types`, `Accounts`, `Folders` or `Assets`; `currency`: an optional asset id, none meaning the wallet's reporting currency; `prices` |

In the two types of charts `step` is optional: `day`, `week`, `month`, `quarter` or `year`, none meaning the
one the server picks; `currency` is an optional asset id, none meaning the wallet's reporting currency. `prices` of the
two types of net worth and of `Allocation` is optional: `All` or `Market`, none meaning `All`.

`accounts` and `folders` are the accounts dimension of the ledger filter
(`wallets-ledger-filter`): each at most 50 distinct ids, a folder standing for every account in
it and its sub-folders when the card is shown. With both empty the card covers every `Asset` and
`Liability` account. `subjects` and `folders` of `UpcomingPayments` are the subjects dimension in the
same way; with both empty the card covers every deposit and holding of the wallet. Every list SHALL be
sent; a missing one is refused as required.

Ids in a card, those of a `filter` included, SHALL NOT be checked against the wallet: an id that is
not in the current wallet (unknown, deleted or of another wallet) is stored and matches nothing
when the card is shown, as in the ledger filter. Further types SHALL be addable without changing
stored cards.

#### Scenario: Too many currencies
- **WHEN** a member saves a `NetWorth` card with four currencies
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.currencies`

#### Scenario: Id outside the wallet
- **WHEN** a member of W saves a `Balances` card with an account of wallet X
- **THEN** the dashboard is saved, and showing the card reveals nothing of X

#### Scenario: Category outside the wallet
- **WHEN** a member of W saves a `TopCategories` card with a category of wallet X
- **THEN** the dashboard is saved, and showing the card reveals nothing of X

#### Scenario: Limit out of range
- **WHEN** a member saves a `TopCategories` card with `limit` 11
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.limit`

#### Scenario: Too many slices
- **WHEN** a member saves a `TopCategories` card with `view` `Pie` and `limit` 9
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.limit`

#### Scenario: Top categories stored without a view
- **GIVEN** a `TopCategories` card with `limit` 10 stored before it had the setting `view`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** it is returned without a view and shows the list, as before

#### Scenario: Days that are not offered
- **WHEN** a member saves an `UpcomingPayments` card with `days` 45 and `limit` 2
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.days` and `cards[0].content.limit`

#### Scenario: Omitted subjects
- **WHEN** an `UpcomingPayments` card is sent without `subjects`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.subjects` as required

#### Scenario: Cards stored before
- **GIVEN** a dashboard saved before these types existed
- **WHEN** a member lists dashboards
- **THEN** its cards are returned as they were saved

#### Scenario: Sums stored without a currency
- **GIVEN** an `IncomeExpenses` and a `TopCategories` card stored before they had the setting `currency`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** both are returned without a currency and show each asset on its own, as before

#### Scenario: Chart without a period
- **WHEN** a member saves a `NetWorthTrend` card without `period`, `from` and `to` and with `step` `decade`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.period` as required and `cards[0].content.step`

#### Scenario: Currency outside the wallet
- **WHEN** a member of W saves a chart card whose `currency` is a custom asset of wallet X
- **THEN** the dashboard is saved, and the card says that its currency is not available and reveals nothing of X

#### Scenario: Unknown price source
- **WHEN** a member saves a `NetWorthTrend` card with `prices` `Manual`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.prices`

#### Scenario: Net worth cards stored without a price source
- **GIVEN** a `NetWorth` and a `NetWorthTrend` card stored before they had the setting `prices`
- **WHEN** a member lists dashboards and opens «Головна»
- **THEN** both are returned without it and show the same figures as before

#### Scenario: Unknown grouping
- **WHEN** a member saves an `Allocation` card with `groupBy` `Colours`
- **THEN** the response is `400` and nothing is stored

#### Scenario: Allocation without folders
- **WHEN** an `Allocation` card is sent without `folders`
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.folders` as required

### Requirement: Change a dashboard
`PUT /api/dashboards/{dashboardId}` (wallet route) SHALL replace the name and all cards with
`{ version, name, cards }` when `version` is the current one, and return the dashboard with
`200` and its next version.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (Invalid,
400); `DashboardNotFound` (NotFound, 404), also for a dashboard of another wallet;
`DashboardVersionConflict` (Conflict, 409) when `version` is not the current one;
`DashboardCardNotStored` (Invalid, 400) when a placeholder names a place the dashboard does not have.

#### Scenario: Cards are replaced in the given order
- **GIVEN** «Огляд», version 1, with the cards A and B
- **WHEN** a member changes it with version 1 to the cards B, C
- **THEN** the response is `200` with version 2 and the cards B, C in that order

#### Scenario: Two members change the same dashboard
- **GIVEN** two members read «Огляд» at version 1 and the first saved a change
- **WHEN** the second saves theirs with version 1
- **THEN** the response is `409` with `DashboardVersionConflict` and the first member's change stays

## ADDED Requirements

### Requirement: Cards this version cannot read
A stored card whose `content` this version cannot read, because its `type` is unknown or a setting of a known type has a value it does not
know or allow, SHALL NOT make other cards or dashboards unavailable. Every answer with a dashboard SHALL return such a card in its place with its title, width and
height and the content `Unsupported { place, storedType }`: its position in the stored dashboard, from 0, and the stored `type`. The
settings themselves SHALL NOT be returned; `storedType` is absent when the stored content has none. Listing dashboards SHALL log a warning for each such card, naming the
dashboard, the place and the type, without the settings.

In a change of the dashboard, `Unsupported` with a `place` SHALL mean the card stored at that place in the version being replaced: its stored
content is kept whole, and it takes the title, the width, the height and the position sent. `storedType` is ignored. A stored card that is not
sent is removed, like any other. The same place twice SHALL be `ValidationFailed` naming `cards[i].content.place`; a place the dashboard does not have
is `DashboardCardNotStored`, and nothing changes. `DashboardVersionConflict` is reported first. In a new dashboard `Unsupported` SHALL be
`ValidationFailed` naming `cards[i].content.type`.

A stored card without a valid frame (title, width, height) is damaged data, not a card of a newer version, and is reported as a server error.

#### Scenario: Unknown type among other cards
- **GIVEN** «Огляд» with the cards «Чиста вартість» and one stored with the type `Sparkline`, and the dashboard «Інвестиції»
- **WHEN** a member lists dashboards
- **THEN** both dashboards are returned, «Чиста вартість» as it was saved and the other card as `Unsupported` with `place` 1 and `storedType` `Sparkline`

#### Scenario: Known type with settings of a newer version
- **GIVEN** an `Allocation` card stored with `groupBy` `Colours`
- **WHEN** a member lists dashboards
- **THEN** the card is returned as `Unsupported` with `storedType` `Allocation`

#### Scenario: Known type with a period of a newer version
- **GIVEN** a `NetWorthTrend` card stored with `period` `last-24-months` and a `TopCategories` card with `limit` 15
- **WHEN** a member lists dashboards, then renames this one and saves
- **THEN** both are returned as `Unsupported`, the response to the change is `200`, and both keep their stored settings

#### Scenario: Renaming keeps the stored card
- **GIVEN** a card stored with the type `Sparkline` and the settings `series` 1, 2
- **WHEN** a member renames the dashboard, puts another card before it and saves
- **THEN** the response is `200`, and the stored card still has its type and settings, now in the second place

#### Scenario: Resizing the placeholder
- **WHEN** a member changes the width of the placeholder and saves
- **THEN** the stored card has the new width and its content is unchanged

#### Scenario: Leaving the placeholder out
- **WHEN** a member saves the dashboard without the placeholder
- **THEN** the stored card is removed

#### Scenario: Place that is not stored
- **GIVEN** a dashboard with 2 cards
- **WHEN** a member saves it with `Unsupported` of `place` 5
- **THEN** the response is `400` with `DashboardCardNotStored` and nothing changes

#### Scenario: Same place twice
- **WHEN** a member saves two cards `Unsupported` of `place` 1
- **THEN** the response is `400` with `ValidationFailed` naming the `place` of the second, and nothing changes

#### Scenario: Conflict before a wrong place
- **GIVEN** another member removed a card meanwhile
- **WHEN** this member saves the former version with a placeholder of the last place
- **THEN** the response is `409` with `DashboardVersionConflict`

#### Scenario: Placeholder in a new dashboard
- **WHEN** a member creates a dashboard with an `Unsupported` card
- **THEN** the response is `400` with `ValidationFailed` naming `cards[0].content.type`, and nothing is stored

### Requirement: Placeholder of a card
«Головна» SHALL show an `Unsupported` card in its place and size, named by its title, else by its type when the page knows it, else «Картка нового
типу», and say that this version cannot show the card and that its settings are kept, per the approved mockups
(`design/keep-unknown-dashboard-cards/`). In edit mode it SHALL be moved by its menu, resized and removed like other cards, but not set up; the editor SHALL NOT offer such a type.

When the dashboard was deleted while it was edited, saving it as a new one SHALL leave the placeholders out, and the notice SHALL say so beforehand.

#### Scenario: Card of a newer version
- **GIVEN** a dashboard with «Чиста вартість» and a card stored by a newer version
- **WHEN** a member opens «Головна» after going back to this version
- **THEN** «Чиста вартість» shows its sum, and the other card says that this version cannot show it and that its settings are kept

#### Scenario: Rearranging around the placeholder
- **WHEN** a member moves «Чиста вартість» after the placeholder, saves, and the app is upgraded again
- **THEN** the card of the newer version works as before, in the first place

#### Scenario: Deleted dashboard with a placeholder
- **GIVEN** another member deleted the dashboard while this one was editing it
- **WHEN** this member saves
- **THEN** the notice says that the card this version cannot show will not be in the new dashboard, and «Зберегти як новий» saves the others
