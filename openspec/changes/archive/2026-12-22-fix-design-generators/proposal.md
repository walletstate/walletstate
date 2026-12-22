## Why

`tools/design/gen_ds.py`, which builds the files of the optional Design System Artifact, failed on `main`: the chart
colours had no usage text and four component pages had no card. `design/components/dashboard-parts.html` had been edited
by hand, so the next run of `gen_components.py` would have dropped its rows of entries and payments. Nothing ran the
generators, so neither was noticed.

## What Changes

- `gen_ds.py` describes every colour token and component page, and names what is missing instead of a `KeyError`.
- The rows of entries and payments and the unsorted queue move into `gen_components.py`; the page itself does not change.
- A new check, `tools/check-design-generators.mjs`, compares the generated pages with their definitions and runs
  `gen_ds.py`. It is one of the fast checks on every pull request.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `build-and-release`: the fast checks include the generated design pages

## Impact

- **Design tools:** `tools/design/`, `tools/check-design-generators.mjs`, `design/README.md`
- **CI:** `.github/workflows/checks.yml`
- No server, web, contract or migration change; the Artifact is not published
