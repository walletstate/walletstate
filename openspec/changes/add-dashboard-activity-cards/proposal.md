## Why

A home screen should also say what happened lately and what needs attention: new entries, the
queue of «Нерозібране», and payments that are due or coming.

## What Changes

- Card «Операції»: the latest entries of a ledger filter, linking to «Операції» with it.
- Card «Нерозібране»: how much waits in the queue, linking to it.
- Card «Найближчі виплати»: due and next payments of deposits, bonds and funds, with forecasts marked.

**UI (design + web):** three card views and their settings in the card editor.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: three card types

## Impact

- **Module:** `dashboards` (types and validation); data from the entries, unsorted, deposits and holdings endpoints
- **Depends on:** `add-dashboards`

> Status: short proposal — split from `add-dashboards`; to be reviewed, then expanded with specs, design and tasks before implementation.
