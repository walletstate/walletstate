# Розподіл балансу

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-26 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-dashboard-allocation-card` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/home-1600.html` | The split by types, by accounts and by folders («Інвестиції» marked) beside «Чиста вартість» with the same total |
| `mockup/home-phone-dark.html` | By types and by accounts on a phone, dark |
| `mockup/editor-1600.html` | A new card with the setting «Групувати»: «За типами активів», «За рахунками», «За папками», «Лише активи»; the preview has no links |
| `mockup/editor-phone.html` | The same editor on a phone |
| `mockup/states-1280.html` | One card per state: a marked group, a marked asset, assets alone, more than eight groups, own prices and an asset without a price, tiny sectors, one group with one asset, a long sum, only below zero, nothing to split, no currency, the rings above the list, the narrowest and the lowest card, the full width. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- The inner ring is the groups, the outer one the assets of each, with the same edges. Assets are shades of the colour of their group.
- The exact total is above the rings on the right; the hole is too small for it and holds a short sum («477 тис. ₴»).
- The list is the legend on two levels. A group with a single asset is one row with both names.
- Marking a group marks its assets; marking an asset marks its group. The middle then shows the share and the name.
- What is below zero has no sector: it is named under the rings, with the sum of the sectors, so the figures add up.
- The rings stand beside the list from 400 px of card content, and above it on a narrower card.

## Known gaps

- Sample data is made up.
- The lighter shades are below 3:1 against the surface; gaps, the order and the legend tell the sectors apart.
- Described in the spec and not drawn: loading and failure, which are those of the other cards, and a retired account («архів»).
- Styles are the `ring is-double`, `dash-alloc` and `alloc-row` classes of `design/tokens/components.css`, with the reference page `design/components/chart-parts.html`.
