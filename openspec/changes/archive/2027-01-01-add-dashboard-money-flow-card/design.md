## Context

The owner asked for a card with a flow diagram that shows where the money came from and where it went, and, on the first plan, to see both what was spent and what was invested in assets, then also deposits apart. `GET /api/analytics/categories` gives
the income and the expenses of a filter. Purchases of assets are postings on `Conversion`, and money on deposits is a transfer; no query of analytics reads either.

Gate 1 (specs, design, tasks) approved by the owner on 2027-01-01; they decided that investments and deposits belong to the first version.
Gate 2 (mockup, `design/dashboard-money-flow-card/`) approved by the owner on 2027-01-01.

## Goals / Non-Goals

**Goals:** income, spending, investments, deposits and the rest of a period in one drawing that adds up; the income and expenses of «Витрати й доходи»; no claim the ledger does not support.

**Non-Goals:** accounts as a column; the growth of prices; two levels on a side; a comparison in the card; the placed money on «Аналітика».

## Decisions

**1. Income → all the money → expenses, assets, deposits, the rest.** The ledger does not say which income paid for what, so every flow goes through one node in the middle and none joins an income to an expense. Alternative: a column of accounts. It has to show
money paid from several accounts and transfers as loops, and with many accounts is hard to read.

**2. Invested is what was paid, not what it is worth.** The money on `Conversion` in the entry is exactly what left the accounts. So income − expenses − invested − deposits is the change of the other money, without a node for differences of prices. Alternative: units
bought at the price of the day, which differs from what was paid and leaves such a difference. The growth of an asset is not a flow and belongs to «Чиста вартість».

**3. Money is `Fiat`, a holding is any other type,** crypto, commodities and real estate included. Buying dollars is not an investment: they stay in «Залишилось». Alternative: a setting of which types count; nobody asked for it.

**4. Attribution by entry, never split.** One holding takes all the money of its entry; a swap of two holdings is the value of the given one, out of one and into the other; several holdings bought together are «Кілька активів». These cover the forms, the redemptions and the
reinvested payments; the rest can only be written through the API.

**5. Purchases and sales of an asset are netted,** as refunds are in a category. Paid more than received stands in «Інвестовано», the opposite in «Звідки» under «З продажу активів». A sale above the purchase price brings the whole amount received: the card follows money, not profit.

**6. A deposit is an account with deposit terms,** and what was put on it is the net of its postings in money. This covers transfers from any account, interest that stays (it is income and it is on the deposit) and a deposit returned, and keeps the sum exact. Alternative: only
entries of the kind `Transfer`; the kind never drives a figure, and interest would fall into «Залишилось». A savings account without terms is an ordinary account. Opening balances and unsorted halves are left out, as they are no income either.

**7. One read for both.** Assets and deposits answer one question, take the same parameters and are asked for together. A deposit is named by its account, so the browser needs nothing more than the accounts it already has.

**8. A sum of the opposite sign goes to the other side.** An expense category with refunds above spending brought money, so it stands on the left under «Повернення витрат». Both sides then add up exactly, and «Доходи» and «Витрати» above the drawing keep the signs of «Аналітика», so they
equal the card beside it.

**9. The difference is a node,** «Залишилось» or «Із залишків». With a filter of more than the period neither would be true, so it is «Різниця». Unsorted spending makes it too large until it is sorted; the editor says that unsorted entries are not counted.

**10. A trade or a move to a deposit is counted whole by the match of its entry.** The dimensions of a posting (subject, asset, amount) decide for a category which of its lines count; a trade is one fact, and splitting it by them would lose one of its sides. Categories in the filter leave trades out.

**11. One currency,** the card's or the reporting one, as in charts: widths can be compared only within one. Each day is converted at its own price. What has no price is «не враховано».

**12. Grouping and rows.** One `groupBy` for everything: `Folders` is top-level folders of categories, of assets and of accounts, `Categories` (shown as «Без папок») the categories, assets and deposits themselves. `limit` 3–10 is per kind, so that many expenses never push the investments or the deposits into «Решта». A new card is by folders with 5
rows. `FoldersAndCategories` is refused.

**13. Colour says the kind, not the row.** Income has `--chart-income`, expenses `--chart-expenses`, assets and deposits a hue each, the middle and the difference are neutral. Colours by rank would repeat on both sides and suggest that an income and an expense of one colour belong together.
The rows of a kind also stand together under its name.

**14. The names are the text.** They are HTML: two lists, «Звідки» and «Куди», in reading order, beside the nodes on a wide card and under the drawing on a narrow one and on a phone. The drawing is hidden from screen readers, as the rings are. Pointing at a flow or its row, or focusing the
row's link, marks both.

**15. Own SVG.** With one node in the middle there are no crossings and nothing to lay out by iteration: heights are proportional to amounts and a band is two curves. A library (`d3-sankey`) would add a dependency for a small pure function. A flow too thin to see is drawn 1.5 px wide.

**16. Links.** A category opens its entries, a folder those of its categories, an asset or a folder of assets the entries with these assets, a deposit or its folder those of the deposit accounts (none for more than 50 ids); the middle, «Решта», «Кілька активів» and the difference open nothing.

## Contract

| Operation | New | Errors |
| --- | --- | --- |
| `getPlacementTotals`, `GET /api/analytics/placements` | the parameters of `getCategoryTotals` → `{ period, compared, rows: { kind, placed?, deposit?, asset, amount, comparedAmount? } }` | `ValidationFailed`, `AssetNotFound` |
| dashboards | `MoneyFlow { filter, groupBy, limit, currency?, ownPeriod? }` | `ValidationFailed` naming `cards[i].content.groupBy`, `.limit` or a field of `.filter` |

## Backend

- `EntriesQueries`: the sums on the `Conversion` account per matching entry and asset with a non-zero sum and the local day, for each range, by the existing predicate of the filter. `EntriesService` publishes them in the transaction, as the other day sums.
- The sums on the deposit accounts per asset and day, without entries on `Opening` or `Unsorted`, in the same way. The accounts come from `DepositsService`, a new read of the accounts of all terms in the transaction.
- The attribution of **Money put into assets** is a pure function in the domain of analytics; the types of the assets come from `AssetsService`. Its day sums go through the conversion of the totals by account and subject (`convertedGroups`), so the prices are read once.
- The comparison comes with the shared parameters and costs nothing extra; the card does not use it.
- `dashboards`: one case of `CardContent` and of `CardContentBody`, one validator; `filter` requires a period. No migration.
- The read is bounded by the exchanges and the postings on deposits of the period. Measured with 10 000 exchanges, 10 000 spendings and 1 000 moves to deposits in a year, with `in`: 290 ms for the first request after a start, then about 90 ms (30 ms for the totals by category); the target is 200 ms.

## UI design

Pages in `design/dashboard-money-flow-card/mockup/`, starting from `design/dashboard-category-rings/`: `home-1600` (the card among others), `home-phone`, `home-phone-dark`, `editor-1600`, `editor-phone`, `states-1280` (spent and invested above income, an asset sold, a deposit returned, a marked
row, «Решта», a refund, a narrowed card, no income, no sums, what has no price, no currency, a narrow and a low card), `states-dark-1280`.

A new card is 8 × 6; a lower card scrolls. New: the flow diagram in `design/components/`, and the tokens `--chart-invested` and `--chart-deposits`, all four hues told apart under colour blindness. Glossary: «рух коштів», «інвестовано», «на депозити», «залишилось», «із залишків».

## Risks / Trade-offs

- [A savings account without deposit terms is not under «На депозити»] → the editor says that a deposit is an account with terms.
- [Unsorted spending makes «Залишилось» too large] → said in the editor; «Нерозібране» shows the queue.
- [A holding received as income, such as a staking reward, is in «Залишилось» though it is not money] → rare; its amount is in the income.
- [Over 30 rows in «Куди» at the largest limit] → `limit`, and the card scrolls.
- [Rollback] → a placeholder from 0.4.0 on; for 0.3.1 and earlier a backup is needed.

## Migration Plan

None: the cards are `jsonb`, and nothing else is stored.
