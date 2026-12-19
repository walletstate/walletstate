## Context

`dashboards` stores cards as `jsonb` and the browser runs their queries
(`openspec/changes/archive/2026-12-19-add-dashboards/design.md`). Its two types know only accounts and
folders. `GET /api/analytics/categories` already takes the whole ledger filter and a comparison, and
«Аналітика» turns its rows into sums per asset, folder and category. The filter's types and rules
live inside `wallets` (`entries`, `SubjectId` in `subjects`), out of reach of another module (§XI).

Gate 1 (specs, design, tasks) approved by the owner on 2026-12-19.
Gate 2 (`design/dashboard-spending-cards/`) approved by the owner on 2026-12-19.

## Goals / Non-Goals

**Goals:** two card types whose figures equal «Аналітика» for the same filter; one set of filter
rules for queries and saved filters; a filter that later card types reuse.

**Non-Goals:** conversion, series, charts; custom comparison dates in a card; a period common to a
dashboard; picking one asset other than through the filter; new analytics queries.

## Decisions

**1. A card stores the filter's parameters, not a second model.** `filter` is an object with the names
and value formats of `wallets-ledger-filter`, as the address has them; the web already converts
between `LedgerFilter` and these names. The stored form is what passed validation, normalised
(trimmed, without repeats). Alternative: a query string in one field; rejected, because
errors could not name a field and the MCP tools would have to build a string.

**2. One validator.** `LedgerFilterQuery`, `LedgerFilterValidation` and the filter's value types move to
`wallets.api`, as `AssetBodyValidation` is there already, together with `SubjectId`. `DashboardsValidation` maps a card's filter
to `LedgerFilterQuery` and nests its violations under `filter`. Resolution and SQL stay in `entries`.
Alternative: check only the shape in `dashboards`; rejected: a stored filter that the totals endpoint
refuses would be a card that always fails. Later narrowing of the filter's rules now also affects
stored cards; this is added to the evolution rules in `domain-model.md`.

**3. Lists are required (`RequiredList`)**, like the lists of the existing types: a dropped `account` would
otherwise silently widen the card to every account.

**4. A period is required.** «Аналітика» reads an address without a period as «Цей місяць», so a card
of «all time» would link to different figures. Open ranges (`from` alone) remain for long spans.

**5. Comparison is `Previous` or `None`.** Fixed comparison dates beside a relative period go stale
the next month. They can be added later as an optional setting without a migration.

**6. Shares are per asset and of the positive rows.** With refunds in the denominator shares could exceed
100 % or turn negative. So negative rows are named apart, while the heading keeps the net total, equal
to «Аналітика». Netting happens first: a folder's refunds reduce the folder. Rounded shares may not
add up to exactly 100 %; they are not adjusted.

**7. Folders mean top-level folders.** One level keeps rows comparable and never counts a category twice.
To look inside a folder, a card filters by it and ranks categories.

**8. Links.** Both cards link to «Аналітика» (filter and comparison) and «Операції» (filter). A category
row uses `sumQuery`. A folder row lists the categories it sums instead of the folder, because the
folder could widen a filter that names categories; above 50 categories (the filter's limit) the row
has no link. Income and expense totals have no link of their own: the ledger filter cannot say
«every expense category» without listing them.

**9. Web structure.** `totals-view`, `sum-links`, `span-text` and the comparison's types move from
`features/analytics` to `core/analytics`, since features do not import each other. The registry gets
two entries; `CardKind.needs` returns data needs of two sorts, valuations and totals. `CardData` caches totals by
their query like valuations, so cards with one filter share a request, and asks again after a
write. Totals asked for only by the editor's preview are dropped when it closes, so they are not
asked for again after every write. `LedgerLookups` (subjects, folders of assets) is entered only when a card or
the editor needs a filter. Pure functions `cards/income-expenses/` and `cards/top-categories/` turn an
answer into rows; `cards/filter.ts` holds the summary, «gone» and links.

**10. The panel sits inside the editor.** `ws-ledger-filter` goes into the form column with its sections
collapsed except the period, beside the live preview. Alternative: the filter
sheet over the editor; rejected, because it stacks two dialogs and hides the preview. Confirmed
at gate 2; on a phone the preview comes first, as in the existing editor.

**11. A broken filter is repaired, not replaced.** The editor names the values that no longer exist as
removable chips, because the panel lists only what it knows. Changing the type keeps missing ids
too, so the next type says «gone» instead of showing the whole wallet. Found in the review, with the
rules on invalid ranges and the size of a new card.

**12. Categories newer than the page.** When totals name a category the page does not know, `CardData`
reloads the accounts once per such set, as «Аналітика» does.

## UI design

Pages in `design/dashboard-spending-cards/mockup/`, starting from `design/dashboards/`: `home-1600`
(both cards among the existing ones), `home-phone-dark`, `editor-income-1600`, `editor-top-1600`,
`editor-top-phone`, `states-1280` (two assets, no previous period, refunds apart, narrowed filter,
filter gone, no sums, loading, failure, the narrowest width). Default sizes: 4 × 3 for «Витрати й
доходи», 4 × 4 for «Топ категорій». A row's share is also drawn as a thin bar, with the number always
in text. Bars, rows and the filter line join the `dash-` classes of the design system. The glossary
gets the names of both cards, «частка» and «решта».

Settled in the mockup: the links stand beside the period and wrap under it on a narrow card, so a
card two rows high does not scroll; «Витрати й доходи» turns from rows into three columns at 460 px of
the card's body; a card with two assets and a narrowed filter may scroll at 4 × 4.

## Risks / Trade-offs

- [Moving the filter to `wallets.api` touches many imports] → a mechanical first step with
  `sbt updateContract` showing no diff.
- [An older server cannot read the new types, and one unreadable card hides the whole list] → going
  back to an older version after saving such cards is not supported; the same holds for every new type.
- [Each distinct filter is a request] → equal ones are shared; a dashboard holds at most 40 cards.
- [A long filter panel in the editor] → collapsed sections; checked on the phone mockup.
- [A dashboard left open past midnight shows yesterday's period] → as on «Аналітика»; the dates are
  written on the card.

## Migration Plan

None: new types in the existing `jsonb`, stored cards are unchanged.
