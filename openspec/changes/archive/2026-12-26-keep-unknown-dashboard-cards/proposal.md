## Why

A dashboard's cards are stored as one value and read strictly. One card this version cannot read, for example of a type added by a newer release, makes the list of
dashboards fail with a server error, so after going back to an older version «Головна» opens no dashboard of the wallet at all. Every release that adds a type of card makes
going back impossible without a backup.

## What Changes

- **Only the card is lost from view.** The list returns every dashboard and card; a card that cannot be read comes as a placeholder of the type `Unsupported`.
- **Nothing stored is lost.** Renaming the dashboard, moving, resizing or adding cards and saving keep the stored settings of such a card as they were. After an upgrade it works again.
- **The placeholder cannot be forged.** It names a stored card by its place; a client can neither create an unknown type nor change the settings behind it.
- **The same for a known type whose settings cannot be read,** for example with a new value of a choice. The server logs a warning for each such card.
- **«Головна» says what happened:** this version cannot show the card, its settings are kept. In edit mode the card can be moved, resized and removed.

Left out: keeping settings a newer version added to a card this version can still read; help for versions already released (0.3.1 and earlier).

**UI (design + web):** the text of one card state and one sentence in the notice about a deleted dashboard (`design/keep-unknown-dashboard-cards/`).

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: reading, saving and showing a card this version cannot read

## Impact

- **Modules:** `dashboards` only; no other module's `api` is used in a new way.
- **API:** `Unsupported { place, storedType }` in the content of a card; a new error `DashboardCardNotStored` (Invalid, 400) of `PUT /api/dashboards/{dashboardId}`.
- **Isolation:** no new table. A placeholder is resolved only among the cards of the same dashboard, read in the wallet's transaction under forced RLS.
- **MCP:** the description of cards.
- **No migration;** the stored form does not change.
