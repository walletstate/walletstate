# Графік ціни активу

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-31 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/archive/2026-12-31-add-asset-price-chart` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/asset-1600.html` | The page of a fund: the chart of 12 months in the card «Ціни» between the filter and the table, with an own purchase marked, a gap of August and the latest price with its change |
| `mockup/asset-gaps-1280-dark.html` | A fund priced once a month, dark: each price a dot, a dashed level line between them and up to today, one manual price |
| `mockup/asset-phone-dark.html` | The first page on a phone, dark: the periods over the full width, the marked price above the line |
| `mockup/states-1280.html` | One card per state: one source alone (market prices, own exchanges), «Усі» with two currencies, one currency chosen, 30 days with weekends, the same prices as a table, a long history by weeks, no price from the chosen sources, too few prices, loading, failure |

## Decisions shown in the mockups

- The chart is in the card «Ціни», so the filters by the other asset and by source govern the chart and the table. The period is a segmented control, which tells it apart from the filter, and applies to the chart alone.
- Sources are switches with a tick, since several may be on, while the asset is a choice of one. All are on at first; the last one stays on. An asset with one source has no switches.
- «ринкова» alone gives a line without the bumps of own purchases; the latest price and the change are then of market prices too.
- The name of the pair and the date stand above the latest price, so with «Усі» it is clear which pair is drawn.
- One line of the prices the wallet uses. An exchange is a hollow circle, a manual price a diamond; market prices have no mark, only a small dot when they stand alone.
- Dashed and level is «нової ціни немає»: the last known price holds until the next one.
- As in the other charts, the line above the plot is the legend until a point is marked, and then the date and time, the source and the exact price.
- The axis writes prices out («1 050»), not «1,05 тис.», below a million. Its dates stay where they are when a point is marked.

## Known gaps

- Sample data is made up; bitcoin's prices too.
- Described in the spec and not drawn: an asset without any price (the card stays as in [prices/asset-custom](../prices/mockup/asset-custom.html)), the page of UAH.
- Not drawn: an asset with a single price has no periods, and its text says that a chart needs at least two prices.
- The administration page of a global asset has no chart yet.
