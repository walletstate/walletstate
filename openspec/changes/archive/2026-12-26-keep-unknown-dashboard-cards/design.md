## Context

`DashboardsQueries` decodes the jsonb `cards` as `List[Card]`. A card with an unknown `type` fails the row, the row fails `allDashboards`, and that is used by the list, by creating,
moving and deleting. A test reproduces it: the list answers `500` (`DashboardsSpec`, «a card of an unknown type leaves the other cards and dashboards readable»).

The web already shows «Картка нового типу» for a type the page does not know, but only when a newer server sends it to an older page.

## Goals / Non-Goals

**Goals:** going back to a version that has this change leaves the dashboards usable, and coming forward again finds every card as it was.

**Non-Goals:** versions already released: 0.3.1 and earlier cannot be helped. Keeping an optional setting that a newer version added to a card this version can read: such a card is shown without it, and saving
the dashboard drops it, as today. Undoing database migrations.

## Decisions

**1. Read card by card.** The column is decoded as a list of JSON values, and each into a `StoredCard`: `Readable(card)` or `Unreadable(title, width, height, json)`. `json` is the whole stored card. A readable card
is written as today, an unreadable one as its `json` with the current title, width and height.

**2. Any content that does not decode is unreadable, not only an unknown `type`.** A newer version can also add a value to a choice (`groupBy`, `view`, `step`), which breaks the wallet in the same way.
So that damage is not hidden, listing dashboards logs a warning with the dashboard, the place and the type, never the settings.

**3. The frame of a card stays strict.** A card that is no JSON object, or whose title, width or height breaks the rules, still fails loudly: no release may narrow or extend them without a data migration (`domain-model.md`). Guessing a size
would hide real damage.

**4. In the contract: one more case of `content`, `Unsupported { place, storedType }`.** `place` is the card's position, from 0, in the stored dashboard; `storedType` is the stored `type`, to name it.
Alternatives: sending the raw settings out and back lets a client change what this version cannot check; an id for every card needs a data migration, and cards have no ids on purpose.

**5. Saving resolves `place` against the version being replaced.** `PUT` already names the `version`; for that version the places are fixed, so no other identity is needed. In one transaction the service reads the row, checks the version, puts the
stored cards in and updates with the same condition on the version as now. A conflict is reported before a wrong place. `storedType` in a request is ignored.

**6. `place` may name any stored card, also one this version can read.** The server can be upgraded while a page is being edited; the card is then kept as stored instead of refusing the whole change.

**7. Refusals.** The same place twice is `ValidationFailed`; a place the dashboard does not have is `DashboardCardNotStored`. A new dashboard has no stored cards, so `Unsupported` in `POST` is
`ValidationFailed` naming `cards[i].content.type`. Any other unknown type is a malformed body as now.

**8. In edit mode the placeholder can be rearranged, not set up:** moved by its menu, resized by the corner, removed. It has no grip for dragging, as now. The corner is new for it: a card of a type the page does not know still has none.

**9. A dashboard deleted while it was edited.** «Зберегти як новий» leaves placeholders out, because their settings were deleted with the dashboard; the notice says so before the member chooses.

**10. Two different texts.** A type the *page* does not know keeps «Оновіть сторінку». For `Unsupported` reloading does not help: «Ця версія застосунку не може показати цю картку. Її налаштування збережено, і вони чекатимуть на оновлення застосунку.»
The heading is the card's title, else the name of a known `storedType`, else «Картка нового типу».

**11. A content this version reads but would refuse is a placeholder too.** Periods, limits and days are plain text and numbers in the stored card, so a newer value (`last-24-months`, `limit` 15) decodes. Shown as
a normal card it would be sent back on every save and refused, blocking the whole dashboard. So when a dashboard is answered, each content passes the rules of a request; one that breaks them is `Unsupported`, and its `place` keeps it.

## Contract

| Operation | New | Errors |
| --- | --- | --- |
| `GET /api/dashboards`, and every answer with a dashboard | `content: Unsupported { place, storedType }` | as before |
| `PUT /api/dashboards/{dashboardId}` | the same case in the body, meaning «keep this card» | `DashboardCardNotStored` (Invalid, 400) |
| `POST /api/dashboards` | — | `ValidationFailed` for `Unsupported` |

## Backend

- `StoredCard` in the domain with its codec; `Dashboard.cards: List[StoredCard]`; `DashboardView.of` gives placeholders their places.
- `DashboardEdit` carries `EditedCard`s, `Replaced` or `Kept`; the service resolves the kept ones.
- The type name `Unsupported` is never stored: a stored card that says so is itself unreadable.
- `DashboardsValidation.accepts` runs a stored content through the rules of a request; the listing route logs the warnings.
- `CardsNote` for MCP: an assistant sends an `Unsupported` card back unchanged to keep it, and leaves it out to delete it.

## UI

Two states on one page, wide and phone: the card in view and edit mode, and the notice about a deleted dashboard with a placeholder among the cards. `CardType` in the web stays the types that can be added, without `Unsupported`.

## Risks / Trade-offs

- **It works only from the release that has it.** Going back from 0.4.0 to 0.3.1 with a saved «Розподіл балансу» still fails, so a backup before that upgrade stays necessary. Released in 0.4.0, it protects going back to 0.4.0.
- **An older version still has to start on the newer database.** This change does not touch that, and going back with newer migrations applied was not tried here.
- **A warning for every listing** of dashboards with such a card: at most 40 cards a dashboard, and only after going back.
- **An older page with this server** shows `Unsupported` as a type it does not know and sends it back unchanged, which keeps the card.
