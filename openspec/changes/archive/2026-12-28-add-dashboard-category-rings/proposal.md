## Why

«Топ категорій» as a ring shows either the categories or their folders. To see both what the money goes to and what each part
consists of, a member needs two cards, and has to match them by eye.

## What Changes

- «Топ категорій» with «Кругова діаграма» gets a third value of «Групувати»: «За папками й категоріями». It draws two rings: the
  folders inside, the categories of each folder outside.
- The list beside the rings is their legend on two levels: a folder with its categories, each with the amount and the share.
- It works for expenses and for income, with the filter, the period and the currency the card already has.
- Stored cards and new ones stay as they are; the new value is chosen in the editor.

Left out: the list with bars on two levels, sub-folders as a ring of their own, opening a folder inside the card, two rings on «Аналітика».

**UI (design + web):** the two rings and the two-level legend of «Розподіл балансу» in «Топ категорій», and the card's editor.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `dashboards`: the grouping `FoldersAndCategories` of `TopCategories`, its split, its rings and its place in the editor

## Impact

- **Modules:** `dashboards` only (one value of a setting); no other module's `api` is used in a new way
- **Data:** the browser reads `GET /api/analytics/categories` as the card does now; no new endpoint and no new request
- **Isolation:** the setting is stored in the `dashboards` table, which is wallet-scoped with forced RLS; the ids of a card are still not trusted
- **No migration:** a new value in the existing `jsonb`. 0.4.0 shows a placeholder in place of such a card and keeps its settings; 0.3.1 and earlier cannot open the wallet's dashboards while one is stored
- **Depends on:** nothing open
