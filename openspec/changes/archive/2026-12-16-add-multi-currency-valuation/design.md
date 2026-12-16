# Design

## Context

The conversion rule lives in the pure `wallets/prices/domain/Conversion` (`rate`, `convert`,
`pairsNeeded`). `ConversionServiceLive` asks `pairsNeeded` for every directed pair a conversion may
read, loads the latest stored (market, manual) and derived price of each pair at or before T in
the wallet's transaction, and then applies `convert` in memory. The pivot is one
`Option[AssetId]`, resolved by `PivotAsset` from `PricesConfig.pivot` (`prices.pivot`,
`PRICES_PIVOT`) and cached once found. Valuation, the accounts screen and every other caller go
through `Prices.convert` in `wallets.api`, so they all gain from the new rule unchanged.

## Goals / Non-Goals

**Goals:**
- Paths through up to two pivots, chosen deterministically, with no stored or precomputed rates.
- Pivots configured per deployment, in order.

**Non-Goals:**
- No general graph search (paths longer than three legs, chains through non-pivot assets).
- No change to the contract, the database or the UI; no multi-currency display (later, with
  analytics and dashboards).
- No conversion at many instants (that is `add-analytics-trends`).

## Decisions

**Read-time paths, not a cross-rate job.** A job writing `asset → USD` market prices would leave
manual and derived prices (per wallet, which a global job cannot write, §III) unconverted, would
depend on the order and reruns of the other jobs, and would store synthetic prices as `Market`.
Paths at read time cover every source and all history at once. Cost: a conversion loads more
pairs, still a small fixed number per asset (below).

**Bounded paths over the ordered pivots.** After the pair step: every single pivot in order, then
every ordered pair of different pivots. Fewer legs win, then the configured order, so the result
never depends on the data's shape beyond whether a leg has a price. A shortest-path search over all
prices was rejected: unbounded reads, and ties between equally short paths would need a rule
anyway. Legs never recurse: each is the pair step (step 2) at T, so staleness and source priority
keep their current meaning per leg.

**`pairsNeeded` grows with the pivots.** For k usable pivots (those that are neither side) it
returns both directions of A–B, A–Pi, Pi–B and Pi–Pj. With the default two pivots that is at most
5 undirected pairs per asset, and Pi–Pj is shared by every asset of a valuation; the existing
`latestStored`/`latestDerived` queries take the list as they do now.

**Config: `prices.pivots`, `PRICES_PIVOTS=USD,UAH`.** `PricesConfig(pivots: List[String])`, read
as a comma-separated string, trimmed, upper-cased, blanks and repeats dropped. `PRICES_PIVOT` is
removed rather than kept as an alias: it was a single code with the default USD, and reading an
old `PRICES_PIVOT=USD` as the whole list would silently drop UAH. The release notes say so (§VIII
covers data, not config; the API and config carry no compatibility guarantee in `0.x`). Defaults
match the built-in jobs (CoinGecko in USD, NBU, Inzhur and bonds in UAH); a deployment with other
sources sets its own list.

**`PivotAsset` → `PivotAssets`.** Resolves the codes to active global assets in the caller's
transaction, keeping the order and leaving out codes not found. A found list is cached only when
every code was found, so an administrator who adds a missing currency later does not need a
restart (as today for one pivot). A pivot asset that is later retired stays cached until restart,
also as today.

**`convert` signature.** `pivot: Option[AssetId]` becomes `pivots: List[AssetId]`; the order of
steps is the spec's. Property and unit tests in `PriceDomainSpec` cover each scenario of
**Conversion**; the service test covers **Valuation in any currency** against real Postgres with
RLS.

**No UI change.** The accounts screen and asset pages already show what valuation and conversion
return; values that used to be unconverted now appear. No mockup and no e2e are added; the
existing e2e of valuation keeps passing.

## Risks / Trade-offs

- [A leg priced long ago makes a path valid with a stale rate] → as today for the pair and one
  pivot: the at-or-before rule is the same for every leg; the asset page shows each price's date.
- [Two pivots compound rounding] → full precision (`DECIMAL128`) is kept on every leg, rounding is
  display only.
- [A self-hoster who set `PRICES_PIVOT` loses that setting] → named in the release notes; the
  default covers the built-in sources.

## Migration Plan

No database migration. Deploying the new image switches the rule; rolling back restores the single
pivot. Nothing is stored, so there is nothing to recompute either way.
