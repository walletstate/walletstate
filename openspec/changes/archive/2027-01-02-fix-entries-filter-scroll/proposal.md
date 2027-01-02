# Proposal

## Why

On a page with a filter column («Операції» and three others), ticking a value after scrolling down often moves the whole application up and leaves most of the window empty. The column also scrolls away
with the list, so a member deep in the list has to go back to the top to change a filter.

## What Changes

- **The application never leaves the window.** Only its content area scrolls; the document behind it does not.
- **The filter column has its own scroll.** It is at most as high as the content area, stays in place while the list scrolls, and keeps «Фільтри» and «Скинути» in view while its sections scroll.
  At the end of the column the wheel does not move the list.
- **After a filter changes in the column** the page shows the start of the result; the column keeps its own position.
- **The same on every page with the column:** «Операції», «Доходи й витрати», «Чиста вартість» and the market prices of the administration.

Left out: widths where the filters open in a sheet (only the first point applies there), the page of an account, a fixed toolbar above the list, returning to the same place of the list after opening an entry.

**UI (design + web):** the filter column of four pages (`design/fix-entries-filter-scroll/`). No new texts.

## Capabilities

### New Capabilities

- None

### Modified Capabilities

- `design-system`: the filter column scrolls on its own; the document does not scroll behind the application

## Impact

- **Modules:** `web/` and `design/` only. No server, API, MCP or migration change; no wallet data is read in a new way.
- **Rollback:** nothing is stored.
