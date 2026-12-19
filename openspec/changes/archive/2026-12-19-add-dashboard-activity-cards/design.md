## Context

`dashboards` stores cards as `jsonb`, and the browser runs their queries
(`openspec/changes/archive/2026-12-19-add-dashboards/design.md`). The spending cards added a saved ledger
filter with its editor panel and `CardData` answers shared by query
(`openspec/changes/archive/2026-12-19-add-dashboard-spending-cards/design.md`). Everything the new cards show is
already served: the entries list takes the ledger filter, the queue has a summary, and the overviews
of deposits and holdings carry what is due and the next payment. «Інструменти» already combines the two.

Gate 1 (specs, design, tasks) approved by the owner on 2026-12-19. Gate 2 (mockup in
`design/dashboard-activity-cards/`) approved by the owner on 2026-12-19.

## Goals / Non-Goals

**Goals:** three card types on existing endpoints; the same entries, numbers and terms as «Операції»,
«Нерозібране» and «Інструменти»; nothing that silently shows more than was chosen.

**Non-Goals:** actions on payments or entries from a card; a full calendar of payments; polling; a
common period of a dashboard.

## Decisions

**1. The period of «Операції» is optional.** The cards of sums require one because «Аналітика» reads an
address without a period as «Цей місяць», so the figures would differ. «Операції» reads it as all dates, so
card and screen agree, and «latest entries» is the most natural card. The rule moves from the filter's
validator to the types that need it. The card has no link to «Аналітика» for the same reason.

**2. The number of rows is a setting, not a result of the height.** As in «Топ категорій»: the same
card shows the same rows on every layout, a phone (where cards are as tall as their content) has a bound, and
resizing does not change requests. A card too low scrolls. The range is 3–20, 5 by default, which fits the
default height. Alternative: as many rows as fit; rejected, because rows differ in height with the width, and
the phone has no height to fit.

**3. «Операції» asks for one row more than it shows**, so it knows whether there are others without counting them.
The answer is shared by query and limit in `CardData`, like totals.

**4. The name of a period without its dates.** `GET /api/entries` does not return the resolved dates, and
computing them in the browser would be a second implementation of the presets. Every row has its date.

**5. `UpcomingPayments` reads the two overviews.** They give every due item and one next payment per
instrument. A monthly fund is therefore one row, not three, in 90 days. A schedule request per instrument
would give all of them, but a wallet with 30 bonds would make 30 requests; an endpoint for a calendar of
payments belongs to a change of its own if it is missed. A deposit with a due accrual has no upcoming one,
because `nextAccrual` is the first unrecorded period; it appears once the due one is recorded.

**6. Ends of terms and redemptions are rows too.** The first upcoming payment of a bond on its last day is the
coupon, so the redemption would be missing exactly when it matters. The card takes redemptions from
`bond.maturesOn` for bonds with units, as «Погашення» on «Інструменти» does, and the ends of deposit terms
from `nextMaturity`. The amount of a redemption is shown when it is the next payment; otherwise it is
`units × faceValue`, in `faceAsset`, rounded as the schedule rounds. The end of a term shows no amount.

**7. Days are one of four values** (30, 90, 180, 365; 90 by default): enough for monthly funds, half-yearly
coupons and yearly deposits, and simple to choose. Due items ignore the days: they stay until closed.

**8. «До запису», not «прострочено».** A due item means that the date came and nothing is recorded; the money
may well have arrived. So the term of the glossary is used, with the number of days, in a neutral tone.

**9. Selection by subjects and folders of subjects**, both lists required, as accounts are in `Balances`. The editor
offers only deposits and holdings, plus what was chosen before. Archived subjects are left out, as on
«Інструменти». The choice is not shared with the subjects of a ledger filter: there they usually are things
money is spent on.

**10. `Unsorted` has no settings.** The queue is one per wallet. It is stored as `{"type":"Unsorted"}`; a case class
without fields under `@discriminatorName` is checked first against the JSON codec, the OpenAPI schema and the
client generator, before anything is built on it.

**11. Web structure.** `Need` gets `entries` (query and limit), `unsorted` and `payments`. Entries answers are cached,
watched and dropped like totals, and their unknown accounts and assets reload the lookups once. The unsorted
summary is asked for through `UnsortedApi` in `CardData`: the store of the page stays in its feature and
swallows failures. `payments` enters `DepositsStore` and `HoldingsStore` of `core`, only when a card needs
them; they already reload after a write. `dueItems`, `maturityItems` and `addDays` move from
`features/accounts` to `core/holdings`, with the number of days as a parameter. The row of an entry (title, route, amounts)
becomes a shared function of `core/entries`, so card and list cannot differ. Views: `cards/entries/`,
`cards/unsorted/`, `cards/upcoming-payments/`, each with a pure function that turns data into rows.

**12. The editor's model holds the settings of every type** already; `switchType` carries what two types share, and
a type that shares nothing leaves the last choice untouched for the next one.

**13. Refresh.** `EntriesStore.written` counts every write that moves entries, the merges and payments included, and
`CardData` already listens to it; the new answers join. Imports arrive in the background without a signal to the
browser; the cards show them the next time «Головна» is opened, as every other screen does.

## UI design

Pages in `design/dashboard-activity-cards/mockup/`, starting from `design/dashboard-spending-cards/`: `home-1600`
(the three cards among the existing ones), `home-phone-dark`, `editor-entries-1600`, `editor-payments-1600`,
`editor-payments-phone`, `states-1280` (no entries, filter gone, everything sorted, nothing soon, no instruments,
more than the limit, unknown amount, loading, failure, the narrowest width). Default sizes: 4 × 5 for «Операції» and
«Найближчі виплати», so that 5 rows fit, 3 × 2 for «Нерозібране». Rows join the `dash-` classes of the design system. The glossary gets the
names of the cards, «попереду» and «завершення строку» (of a deposit, apart from the redemption of a bond).

## Risks / Trade-offs

- [Only the next payment of each instrument] → the number of days tells how far the card looks, and «Інструменти» and the
  subject's page have the whole schedule; noted in the proposal.
- [The overview does not say the asset of the next distribution] → the asset of the last announced one is used, as on «Інструменти»;
  wrong only for a fund that announces payments in different currencies. A fix needs the asset in `NextPayment`.
- [The overviews compute schedules for every instrument] → asked for only when a card needs them, once per page.
- [An older server cannot read the new types] → as with every new type, going back to an older version after saving
  such cards is not supported.
- [A dashboard left open shows an old queue] → accepted; opening «Головна» again reads it.

## Migration Plan

None: new types in the existing `jsonb`, stored cards are unchanged.
