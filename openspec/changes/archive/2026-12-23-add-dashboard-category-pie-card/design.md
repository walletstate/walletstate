## Context

`TopCategories` already ranks categories or top-level folders of a saved filter, with shares of the positive rows, «Решта», rows
below zero named apart, unpriced assets and links to the entries. The owner asked for a pie chart of expenses by categories and by folders of categories.

Gate 1 (specs, design, tasks) approved by the owner on 2026-12-23: the ring is a view of «Топ категорій», not a type of its own. Gate 2 (mockups in `design/dashboard-category-pie-card/`) on the same day.

## Goals / Non-Goals

**Goals:** see the split of a period as a ring, with the same figures as the list and «Аналітика»; stored cards unchanged.

**Non-Goals:** opening a slice inside the card; nested rings; a ring on «Аналітика»; a comparison; new endpoints.

## Decisions

**1. A view of «Топ категорій», not a new type.** A separate type would have the same filter, side, grouping, limit and currency, and the same rules for
shares, refunds and what has no price; the two would have to be kept equal. As a view, a member changes a list into a ring without setting the card up again, and income comes with the
setting that exists. The cost: «Кругова діаграма» is not in the list of types, so the summary of the type says that it can be a ring. Alternative: a type `CategoryPie`; easier to find, more to maintain,
and an older server cannot read a dashboard that has it.

**2. `view` is optional: `Bars` or `Pie`, none meaning `Bars`.** Stored cards decode without it, as they did with `currency`. A server of 0.3.0 ignores a field it does not know, so after
going back the card is a list, and the view is lost only when that dashboard is saved there. A test pins that an unknown field is ignored.

**3. Folders are the top-level ones,** with everything in them, and a category outside folders is a slice of its own, as in the list. What is inside one folder is a second card
with that folder in the filter and grouped by categories. Alternative: a choice of level or opening a slice; it can be added later without changing stored cards.

**4. At most 8 slices and «Решта».** More hues cannot be told apart reliably. `limit` is 3–8 with `Pie` and stays 3–10 with `Bars`; the editor offers only what fits and
takes 8 when a card of 9 or 10 rows becomes a ring. The new number is not raised again when the view goes back.

**5. One ring per asset.** Shares across assets cannot be added, and the card already groups by asset. With a currency, which a new card has, there is one ring.

**6. Only positive rows are slices.** A category with refunds above spending is named under the ring with its sum, without a share, as in the list. The total is that of the list, so
with such a row it is less than the slices together; the note says why. With no positive row there is no ring.

**7. The list is the legend and the text of the ring.** Slices go clockwise from the top in the order of the list, and each row has its colour key, name, amount and share. So the ring is hidden from
screen readers, needs no table and no tab stop of its own, and nothing is told by colour alone: pointing at a slice or a row, or focusing a row's link, marks both and shows the
share in the middle. Slices are separated by gaps of the surface colour. The bars of the rows are not drawn.

**8. A slice opens what its row opens:** the entries of the category, or of the folder's categories. «Решта» opens nothing; it has no single list. A preview has no links.

**9. Colour goes by rank,** not by category: eight tokens `--chart-part-1` to `-8`, light and dark, and a neutral one for «Решта». The same category can have another colour next month. Fixed colours per category
would need a stored colour and still repeat among many categories.

**10. Code.** `presentTopCategories` stays the only source of figures and passes the view on. The ring is `web/src/app/ui/chart/ring-chart.ts`, which knows shares and marks and nothing of dashboards. Angles
come from the exact amounts turned into numbers for drawing only; a slice of less than 3° is drawn as 3°, because the gaps beside it cover about half of that.

## UI design

Pages in `design/dashboard-category-pie-card/mockup/`, starting from `design/dashboard-chart-cards/`: `home-1600` (a ring by categories and one by folders among other cards), `home-phone-dark`,
`editor-pie-1600`, `editor-pie-phone`, `states-1280` (a marked slice, «Решта», a refund below zero, all below zero, one category, two assets, what has no price, eight slices,
the narrowest, the lowest and a wide card).

The ring stands beside the list from 400 px of card content and above it otherwise, 168 px across there and at most 240 px beside the list; then the card scrolls. In the narrowest card the amount is under
the name. A new ring is 6 × 4, a new list stays 4 × 4. The sum in the middle shrinks with its length.
The design system gets the ring on `components/chart-parts.html` and the colours in `tokens/colors.css`, checked for contrast and for colour blindness in both themes. Glossary: «вигляд», «кругова діаграма».

## Risks / Trade-offs

- [Close shares are hard to compare in a ring] → the list with amounts and percentages is always there.
- [A ring and a list need more room than the list] → the card scrolls as others do, and a new ring is wider than a new list.
- [A member looks for the pie among the types] → the summary of «Топ категорій» says «списком або кільцем».

## Migration Plan

None.
