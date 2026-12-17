## Context

`shapeOf` (`web/src/app/core/entries/entry-shape.ts`) reads an entry's postings by position and
expects the order `postingsOf` writes. The server stores the order it is given
(«Create an entry»), so entries from imports or the API can carry a simple form's postings in
another order. `subjectSlots` also names the «s» postings by position. `routeOf`,
`entryAmounts` and `formOf` all depend on `shapeOf`.

The entry dialog checks amounts with `amountError` / `checkAmount` (`entry-form.ts`, `decimal.ts`):
a number, positive (or non-zero on «Розширена»), at most 18 decimal places. The asset's `scale`
is not consulted.

Owner's decisions at the plan gate (2026-12-17): match by role in the web, keep the server's
order rule; check the scale in the web only; keep folder sums at full precision (BUG-09 is not a
bug).

## Goals / Non-Goals

**Goals:** the same postings give the same list text, amounts and edit tab whatever their order;
the dialog never sends an amount finer than its asset unless it was already there.

**Non-Goals:** reordering postings on the server; a scale rule in the API or in imports; folder
sums.

## Decisions

- **Match by role.** `shapeOf` classifies each posting once — holding (`isHolding`), conversion
  (`role === 'Conversion'`), expense or income category — and then picks the form's postings by
  class, sign and asset instead of by index:
  - Spending / Income: exactly one holding and one category posting of the right type, opposite
    amounts, one asset.
  - Transfer: two holding postings of one asset, one negative and one positive, and optionally one
    positive expense posting in that asset; from = the negative holding.
  - Exchange: one negative holding (asset A), one positive holding (asset B ≠ A), one positive
    conversion posting in A and one negative in B, and optionally a positive expense posting in A;
    the amounts balance as today.
    Any posting left over, or two candidates for one slot, means no shape (the advanced form).
- **Subjects by role.** `formOf` checks subjects on the postings the shape matched as «s» (the
  category of a spending or income, every posting of a transfer, the holdings and fee of an
  exchange), returned by `shapeOf` alongside the values, instead of fixed indices.
- **Saving rewrites the order.** Saving a reordered entry through a simple tab stores the form's
  canonical order (the server derives the postings). The postings themselves are equal, so this is
  not a change the member sees.
- **Scale in the dialog.** `amountError` gains an optional `scale` and a boolean `keepsOriginal`. The
  dialog passes the scale of the field's chosen asset (`walletAssets.of(id)?.asset.scale`; none when the
  asset has none). When editing, an amount the member types is not checked against the scale if it
  equals (in either sign) one of the amounts the edited version of the entry already has in that asset,
  in any field: an untouched older amount stays editable, and switching a simple tab to «Розширена»
  keeps the values. The originals follow the version being edited, so a conflict reload replaces them
  with the server's. The message reuses the wording of `bond.amountScale` as units
  `entry.amountAssetScale.{one,few,many,other}` (one unit per Ukrainian plural form, chosen with
  `Intl.PluralRules`, because a `$localize` message cannot hold an ICU plural) and
  `entry.amountAssetScale.zero` («Введіть ціле число.») for scale 0. Changing the asset re-validates
  the amount.

## Risks / Trade-offs

- A shape matched by role could accept an entry the old code sent to «Розширена» because of its
  order only; this is the intended fix. An entry with extra postings still goes to «Розширена».
- An amount typed finer than the scale in an older entry's untouched field is accepted (by
  design); the member sees it in full precision on hover, as today.

## Migration Plan

None: web only.

## Open Questions

None.
