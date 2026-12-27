## Context

`TopCategories` ranks categories or top-level folders of a saved filter, as a list or as one ring (`view` `Pie`). `Allocation` draws two rings with a legend on two levels, for
balances. The owner asked for expenses by folder and by the categories in these folders, as an inner and an outer ring.

Gate 1 (specs, design, tasks) approved by the owner on 2026-12-27.
Gate 2 (mockup, `design/dashboard-category-rings/`) approved by the owner on 2026-12-27.

## Goals / Non-Goals

**Goals:** see folders and their categories at once; the total agrees with the other views of the card and with «Аналітика»; stored cards unchanged.

**Non-Goals:** two levels in the list with bars; a ring of sub-folders; opening a folder inside the card; two rings on «Аналітика».

## Decisions

**1. A third value of `groupBy`, `FoldersAndCategories`, not a new type.** The filter, side, limit, currency and what they mean are those of `TopCategories`; a member switches a card they have. Alternative: a
type of its own, easier to find in the list of types, with the same rules kept twice.

**2. Only with `Pie`.** With `Bars` or without a `view` it is refused, naming `groupBy`. A list with bars on two levels is another drawing that nobody asked for; it can be allowed later without changing
stored cards. The editor offers the value only for «Кругова діаграма», and going back to «Список» takes «За папками».

**3. The inner ring is what `Folders` ranks:** the top-level folders with everything in them, and the categories outside folders. The outer ring is the categories of the folder, those of its sub-folders included,
as one level: the owner asked for categories, and a third level would not be readable. A category outside folders is one sector on both rings and one row, as a group with a single part is in «Розподіл балансу».

**4. `limit` counts the folders,** 3–8 as for any ring; the others are one neutral «Решта» on both rings. In a folder a category has its own sector when it is among the five largest and at least 2 % of all sectors, and the
largest one always; the others are «Решта» of the folder, and a single one left over keeps its name. These are the limits of «Розподіл балансу», approved and built; a second setting would be one more
choice for a small gain.

**5. What is below zero is a category, not a folder.** A sector is a category with a sum above zero, and a folder's amount is the sum of its sectors, so that the outer ring always adds up to the inner one. A category with
refunds above spending is named under the rings with its folder and without a share. The sectors less what is below zero are the total, which is that of the other views. So a folder with such a category shows more here than
with «За папками», where the refund reduces the folder; the note under the rings gives the sum of the sectors, as in «Розподіл балансу». Alternative: spread the refund over the folder's other categories; it would invent figures.

**6. Shares are of all sectors,** on both levels: a category shows its part of all spending, not of its folder, so the numbers of one ring can be compared and add up to its folder.

**7. Per asset, as now.** Without a currency every asset has its own pair of rings with its own total; with one, which a new card has, there is one pair, and what has no price is «не враховано».

**8. Links.** A category opens its entries, a folder those of its categories (no link for more than 50, as now), with the card's filter and period. «Решта» opens nothing. A preview has no links.

**9. Reuse.** `DoubleRing` knows nothing of balances and is used as it is. The rule of decision 4 and the two-level legend with its marking move out of `allocation/` into shared parts that both cards use; the figures and the look of «Розподіл
балансу» do not change, and its tests stay as they are. `presentTopCategories` stays the only source of the figures.

## Contract

| Operation | New | Errors |
| --- | --- | --- |
| dashboards | `TopCategories.groupBy`: `FoldersAndCategories`, with `view` `Pie` | `ValidationFailed` naming `cards[i].content.groupBy` |

## Backend

- One case of `CardGrouping` and one rule in the validator of `TopCategories`. No query, no migration.
- The description of the cards for MCP says what the value draws and that it needs `Pie`.

## UI design

Pages in `design/dashboard-category-rings/mockup/`, starting from `design/dashboard-allocation-card/` and `design/dashboard-category-pie-card/`: `home-1600` (expenses on two rings among other cards), `home-phone-dark`, `editor-1600`,
`editor-phone`, `states-1280` (a marked folder, a marked category, «Решта» on both levels, a category outside folders, a refund below zero, only refunds, two assets, what has no price, income, the narrowest and the lowest card).

The exact total stands above the rings and a short one in the middle, as in «Розподіл балансу». A new card with two rings is 6 × 5. No new component or colour. Glossary: «кругова діаграма» may have two rings.

## Risks / Trade-offs

- [The amount of a folder can differ from «За папками» when a category is below zero] → the category is named under the rings, and the note gives the sum of the sectors.
- [An older version does not know the value] → 0.4.0 shows a placeholder and keeps the settings; for 0.3.1 and earlier a backup is needed.
- [Three choices in «Групувати» do not fit a phone in one line] → drawn in the mockup before building.
- [Moving code out of a working card] → the tests of «Розподіл балансу» are not changed.

## Migration Plan

None: the cards are `jsonb`.
