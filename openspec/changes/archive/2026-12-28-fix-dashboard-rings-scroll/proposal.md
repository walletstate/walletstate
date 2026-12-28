## Why

In a card with a diagram beside its rows the whole body scrolls. While the reader goes down a long legend the diagram leaves the view, so a row can no longer be compared with its
sector, and marking a row marks a sector nobody sees.

## What Changes

- **The diagram stays, the rows scroll.** Where they stand side by side, the head of the card (what it shows, its period, filter and total) and the diagram keep their place.
- **The same in every card with a diagram beside rows:** «Розподіл балансу» with one ring or two, «Топ категорій» as a ring and as two rings.
- **The diagram fits the height.** In a low card it is drawn smaller instead of being cut.
- **As before** where there is no room for it: rows under the diagram (narrow cards), cards of one or two rows of the grid, and the phone, where a card is as tall as its content.

Left out: other cards; the size of the diagram in tall cards; the settings of cards.

**UI (design + web):** the layout of these cards (`design/fix-dashboard-rings-scroll/`). No new texts except the name of the scrolling region.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: how a card with a diagram and its rows scrolls

## Impact

- **Modules:** `web/` and `design/` only. No server, API, MCP or migration change; no wallet data is read in a new way.
- **Rollback:** nothing is stored.
