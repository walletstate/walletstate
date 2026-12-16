# Tasks

No UI change, so no design stage and no new contract: the endpoints and their bodies stay as they
are.

## 1. Backend

- [x] 1.1 `PricesConfig(pivots: List[String])` from `prices.pivots` (`PRICES_PIVOTS`, default `USD,UAH`) in `application.conf`, trimmed, upper-cased, blanks and repeats dropped; `PRICES_PIVOT` removed; unit test of the parsing (`" usd, UAH,,USD "` → `List(USD, UAH)`)
- [x] 1.2 `Conversion.convert` and `pairsNeeded` take `pivots: List[AssetId]`: pair, then one pivot in order, then ordered pairs of different pivots, never a pivot that is A or B; update the existing `PriceDomainSpec` tests to the new signature and keep them green
- [x] 1.3 Unit tests (`PriceDomainSpec`): «Through the pivot», «Between two currencies priced in hryvnias», «A manual price in hryvnias valued in another currency», «Through both pivots», «One pivot before two, and the first pivot first», «No path»
- [x] 1.4 Unit test: `pairsNeeded` with two pivots returns both directions of A–B, A–Pi, Pi–B and Pi–Pj and nothing for A = B; property test: converting there and back through the pivots returns the amount (within `DECIMAL128`)
- [x] 1.5 `PivotAsset` → `PivotAssets`: the codes resolved in order to active global assets in the caller's transaction, missing codes left out, the list cached only once every code is found; `ConversionServiceLive`, `WalletsModule` and `TestApp` wired to it
- [x] 1.6 Service test (Testcontainers, RLS): «A pivot missing from the catalogue» — EUR → USD unconverted without a UAH asset, converted once UAH is added, without a restart
- [x] 1.7 Service test (Testcontainers, RLS): «Net worth in euros» — valuation in EUR with UAH, USD, BTC and a fund, nothing unconverted; the existing «the pivot hop is used only when the pivot asset exists» test adapted to the list
- [x] 1.8 `sbt "scalafmtCheckAll; scalafmtSbtCheck; test"` passes; the probe OpenAPI snapshot and the generated web clients do not change

## 2. Web

- [x] 2.1 `npm run check` and `npm run e2e` in `web/` pass unchanged (no web code changes); the only e2e failures are the icon picker on the phone in `icons.spec.ts`, which this change does not touch (named in the PR)

## 3. Docs sync

- [x] 3.1 `domain-model.md`: the conversion rule with ordered pivots (one, then two) and `PRICES_PIVOTS`
- [x] 3.2 The PR body names `PRICES_PIVOT` as removed in favour of `PRICES_PIVOTS`, for the release notes (no other doc lists the variable)

## Workflow follow-up

- Archive the change with `/openspec-archive-change` (merges the delta into `openspec/specs/wallets-prices/spec.md`).
