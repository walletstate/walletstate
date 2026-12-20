## Context

`GET /api/analytics/categories` sums the counted postings, which are on `Income` and `Expense` accounts. The account
the money came from is another posting of the same entry, and nothing in the ledger ties the two together. The subject is on
the counted posting itself. The web already shows the sums by category inside the wallet's folders.

`GET /api/balances` and `GET /api/valuation` take `at`, but only the account page uses it, and its date is lost on a reload.
`BalancesStore` and `ValuationStore` hold the current figures for several screens.

Gate 1 (specs, design, tasks, one pull request for both parts) approved by the owner on 2026-12-20.

## Goals / Non-Goals

**Goals:** groupings that always add up to the totals by category; a past date that cannot be mistaken for today.

**Non-Goals:** groupings in dashboard cards, series by group, shares of one sum between accounts, a date on «Категорії» and «Об'єкти».

## Decisions

**1. A sum has one account or none is named.** Most entries have one account on the other side. For the rest the sign tells
who paid: the fee of a transfer goes to the sender. A tax withheld from income has no account of the opposite sign, so the third step gives it to
the account the rest arrived on, and that account's income minus expenses equals what it received. When two accounts really paid, the sum goes to
«Кілька рахунків».
Alternatives: counting it on both (the total would be wrong); splitting by share (amounts nobody recorded, not exact, and
ambiguous across assets); the first posting (arbitrary, and silently so).

**2. The rule is SQL, with its cases as service tests.** For each counted posting a lateral query nets the entry's own accounts per asset and
applies the three steps. It wraps the typed query of the counted postings, as the sums per day do, so the filter keeps one
definition. Summed per day too when `in` is given, then converted by the same code as the categories.

**3. Two endpoints, not a parameter.** `groupBy` on `getCategoryTotals` would make the meaning and the type of a row depend on a parameter, and
its `category` is required in clients and cards. Two operations with typed ids read better in the client and as MCP tools. Parameters, validator, period,
comparison and conversion are shared with the categories.

**4. Grouping by folder is not a mode of its own.** A folder belongs to one tree, so «by folder» only makes sense together with categories, accounts or
subjects, and each of these trees already sums its folders. What was missing is seeing only the folders: «Згорнути все».
Alternative: a fourth choice «Папки» with a second one for the kind; it would show the same figures in another place.

**5. Links of accounts may show more than the sum.** The ledger filter cannot say «spent from this account», only «touches it». The list
therefore may hold transfers too, and the spec says so. A new filter dimension for this is a change of its own.

**6. The date is the end of the day, today is now.** As on the account page and in net worth over time. Without `date` nothing changes: no `at` is sent and
the shared stores are used. A typed date counts on Enter or on leaving the field, since browsers report every keystroke that completes a
value; a day picked in the calendar counts at once. An empty or unfinished date returns to the one shown.

**7. Dated figures have their own store.** The shared stores stay «now», since entry forms and other screens read them; a store of the page
holds balances and valuation for one date, loads both together and drops late answers. A write refreshes it.

**8. Archived accounts appear on a past date when they had a balance.** The net worth includes them. Hidden, the tree
would not add up to it. Today's view is unchanged.

**9. One change, one pull request.** The second part needs no server work, and both share the design round and the e2e run.

## Contract

| Operation | Parameters | Errors |
| --- | --- | --- |
| `GET /api/analytics/accounts` (`getAccountTotals`) | as `getCategoryTotals` | `ValidationFailed`, `AssetNotFound` |
| `GET /api/analytics/subjects` (`getSubjectTotals`) | the same | the same |

Both are read operations of any member, and MCP tools. Each runs in one wallet transaction with one «now».

## UI design

Pages in `design/analytics-groupings/mockup/`, starting from `design/analytics-trends/` and `design/page-layouts/accounts`:
`by-account-1600` (filter column, folders, «Кілька рахунків»), `by-subject-1280-dark`, `collapsed-1280` (only folders),
`by-account-phone`, `accounts-date-1600` (a past date), `accounts-date-phone-dark`, `states-1280` (no subjects, loading a date, failure of a date).

- The grouping is a segmented control with «Згорнути все» on one row between the summary and the tables, next to what it changes.
- The date stands first in the toolbar of the tree: the net worth card is hidden while a tag is chosen and has no figure without a reporting
  currency, the toolbar is always there. A past date gets a strip at the top with «Повернутися до сьогодні», and the net worth note says
  «На кінець 30.11.2026» instead of «На зараз».
- Reused: segmented control, totals tables, tree, date input, pills, states. New glossary terms: групування, станом на.

## Risks / Trade-offs

- [A lateral lookup per counted posting is slow on many entries] → measured on the data of `add-analytics-trends` (50 000 postings over ten years)
  against its target of 500 ms; if missed, it comes back to this design before anything is cached.
  Measured on 2026-12-20: 50 000 postings over ten years, 20 assets, 69 559 daily prices, over the routes against Postgres in a container,
  the first run and the median of five more. In one currency over ten years by account 374 and 333 ms, by subject 143 and 136 ms (by category
  340 and 215 ms); without a currency 224 and 201 ms by account, 27 and 24 ms by subject; a year compared with the one before
  83 and 79 ms by account. Nothing is cached.
- [Members expect a shared purchase on both accounts] → «Кілька рахунків» is a visible row, and the note explains the rule.
- [Balances move and menus act while a past date is shown] → names and folders are the present ones, and the strip says which figures are old.

## Migration Plan

None: no schema change and nothing new is stored.
