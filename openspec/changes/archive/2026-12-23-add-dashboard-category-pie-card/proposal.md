## Why

«Топ категорій» lists where the money went as rows with thin bars. How the whole is split is read faster from a pie
chart, by category or by folder of categories.

## What Changes

- «Топ категорій» gets a setting «Вигляд»: «Список» (as now) or «Кругова діаграма», a ring of the same rows with the list as its legend.
- The ring works with everything the card already has: categories or top-level folders, expenses or income, the filter with its
  period, a currency or each asset on its own (one ring per asset).
- At most 8 slices, the rest as one slice «Решта».
- Stored cards and new ones start as «Список».

Left out: opening a folder's slice into its categories inside the card, a second ring of sub-folders, a ring on «Аналітика»,
a comparison with the previous period.

**UI (design + web):** the ring as a new form in the design system with eight colours, the card and its editor.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: the view of the top categories card, its settings in the editor and the links of the slices

## Impact

- **Modules:** `dashboards` only (one optional setting and its validation); no other module's `api` is used in a new way
- **Data:** the browser reads `GET /api/analytics/categories` as the card does now; no new endpoint and no new request
- **Isolation:** the setting is stored in the `dashboards` table, which is wallet-scoped with forced RLS; the ids of a card are still not trusted
- **No migration:** an optional field in the existing `jsonb`
- **Depends on:** nothing open
