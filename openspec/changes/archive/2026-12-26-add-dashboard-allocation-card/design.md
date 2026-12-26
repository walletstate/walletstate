## Context

`GET /api/valuation` converts every balance, one asset on one account at a time, and then returns sums per account only. `TopCategories` has a ring (`RingChart`) with eight colours by
rank, a legend that marks sectors, «Решта» and rows below zero. The owner asked for the balance split by asset, with two levels on one chart: type and asset, or account and asset. Gate 1 (this plan) and gate 2 (the mockups) approved by the owner on 2026-12-26.

## Goals / Non-Goals

**Goals:** see what the wealth consists of on two levels at once; the total agrees with the net worth card beside it; nothing negative or unpriced disappears silently.

**Non-Goals:** opening a sector inside the card; history; target shares; the chart outside dashboards; more than two levels.

## Decisions

**1. A new type `Allocation`, not a view of «Баланси» or «Чиста вартість».** «Баланси» lists balances per asset, its currency is optional, and it has no grouping. «Чиста вартість» has up to three currencies. The
split needs exactly one currency and a grouping, so as a view it would switch off most settings of its host. The cost is the rollback (Risks). The ring of «Топ категорій» was
a view because there everything else was shared.

**2. `groupBy`: `Types`, `Accounts`, `Folders` or `Assets`.** The owner named the first two. `Assets` is the plain split with one ring. `Folders` is for wallets with dozens of accounts, where a ring by account is
mostly «Решта»; it costs one more way to name a group. A new card is by types.

**3. By folders, the groups are what lies directly in the closest folder that holds every covered account.** With nothing chosen these are usually the top-level folders and the accounts outside them; when every account sits in one folder, what lies in that folder. With only
«Банки» chosen they are its sub-folders and accounts; top-level folders would give a single sector there. Chosen from the covered accounts, not from balances, so the split
does not change when an account becomes empty.

**4. Balances of one asset are added within a group first.** By types, a debt of 5 000 UAH on a credit card reduces the hryvnias; by accounts, the credit card stays below zero. A sector is an asset whose sum in its
group is above zero.

**5. What is below zero is named, and the sums add up.** A group's amount and share count its sectors only. Everything below zero is listed under the rings as «Нижче нуля» with its group. So: the sectors
together, less what is below zero, are the total of the card, which is the net worth. A short note says so when there is something below zero. Alternative: take debts out of the groups in proportion; it would invent figures.

**6. Limits without a setting.** Eight groups, as many as there are colours that can be told apart; the others are one neutral «Решта» on both rings. In a group an asset has its own sector when it is among the five
largest and at least 2 % of all sectors, and the largest one always; the others are «Решта» of the group. A single asset that would be left over keeps its name. With `Assets`, the eight largest and «Решта».
A setting can be added later as an optional field.

**7. Angles come from the outer ring.** Each outer sector is at least 3° (as in `RingChart`), and an inner sector spans exactly its outer ones, so the two rings always meet at the same edges.

**8. Colour by rank for groups, shades of it for their assets.** The eight `--chart-part-*` colours go to groups by size. The assets are steps of the group's colour towards the surface, told
apart by gaps, the order and the legend, never by shade alone. The same group can change its colour when the order changes, as in «Топ категорій».

**9. The legend is the text of the chart.** A list of groups, each with a list of its assets, both with a colour key, the name, the amount and the share of all sectors. The rings are hidden from screen readers and have
no tab stop. Pointing at a sector or a row, or focusing a row's link, marks it: a group with its assets, an asset with its group. The middle then shows its share and name. A group with a single asset is one row with both names.

**10. Links.** An account opens its page, as in «Баланси»; an asset opens its page with the prices. A type, a folder and «Решта» open nothing. A link to «Операції» by account and asset is left out: the
filter matches an entry when different postings meet the two, so the list would not be what makes up the balance.

**11. `assets` in every account of the valuation,** always sent: `{ asset, amount, value }`, `value` null without a price. The server already has these numbers; one request still serves all cards of a currency and price source.
Alternatives: the browser divides or converts itself, which repeats the price rules; a new endpoint, which repeats the valuation.

**12. The settings `accounts`, `folders`, `currency`, `prices`** follow `NetWorthTrend`: no currency means the reporting one, no `prices` means all prices.

## Contract

| Operation | New | Errors |
| --- | --- | --- |
| `GET /api/valuation` | `accounts[].assets: [{ asset, amount, value }]`, by asset id, balances other than zero | as before |
| dashboards | `Allocation { accounts, folders, groupBy, currency?, prices? }` | `ValidationFailed` naming the field of `cards[i].content` |

## Backend

- `AccountValuation` keeps the converted amounts it is summed from. No new query.
- `CardContent.Allocation` with its body and validator from the parts of the net worth types; the stored form is pinned by a literal JSON test.

## Web

- `cards/allocation/`: a pure function from the valuation, the accounts, the folder tree and the assets to groups, sectors, «Решта», rows below zero and notes. Exact decimal amounts; numbers only for drawing.
- `RingChart` draws one ring now. The outlines for a ring of any radii move into a shared function; the two rings are a component of their own, so «Топ категорій» is not touched.

## UI design

Pages in `design/dashboard-allocation-card/mockup/`, starting from `design/dashboard-category-pie-card/`: `home-1600` (by types and by accounts among other cards, beside «Чиста вартість» with the same total), `home-phone-dark`,
`editor-1600`, `editor-phone`, `states-1280` (a marked group, a marked asset, by folders, assets alone, «Решта» on both levels, below zero, nothing above zero, own prices and «не враховано», one
account with one asset, the narrowest and the lowest card, a long sum).

The hole of two rings is too small for an exact sum (drawn first, about 7 px on a 6-column card at 1280), so the exact total stands above the rings on the right and the middle holds a short one («477 тис. ₴»). The rings stand beside the legend from the same width as in «Топ категорій» and above it otherwise. A new
card is 6 × 5. New in the design system: the two rings, the shades of the eight colours in both themes (the lighter ones are below 3:1 against the surface, so gaps, the order and the legend carry the meaning), the two-level legend. Glossary: «розподіл балансу», «нижче нуля».

## Risks / Trade-offs

- [An older version cannot decode the new type, and then none of the wallet's dashboards open there] → the proposal and the PR say so; a backup before the upgrade. The same was true of every new type so far.
- [Two rings and a two-level legend are a lot for a small card] → the card scrolls; the smallest sizes are drawn before building.
- [Shades of one colour are close to each other] → gaps, the same order in the legend, marking.
- [Small sectors look larger than they are (3°)] → the share is in the legend.
- [The answer of the valuation grows] → one short line per balance; the balances themselves are already read whole.

## Migration Plan

None: the cards are `jsonb`.
