## Why

A QA pass (2026-12-17) found two defects in how the web app treats entries:

- **Posting order decides the shape.** The server stores postings in the order they are sent, so
  an exchange written by an import or the API may hold the same four postings as one written by
  the «Обмін» form, in another order. The web app recognises a simple form only when the postings
  come in the form's own order: such an exchange reads «Рухів: 4 · …» in «Операції» instead of
  its path, and «Редагувати» opens «Розширена» instead of «Обмін».
- **Amounts finer than the asset.** The entry dialog accepts 12,345 ₴ although the hryvnia has two
  decimal places; nothing tells the member that the extra digit is kept but never shown.

## What Changes

- **Shape by role, not by position.** A simple form's shape is matched by each posting's role
  (the holding account, the `Conversion` account, the category or fee category), its sign and its
  asset; the order of the postings is not part of the shape. The list text, the shown amounts
  and the tab «Редагувати» opens all follow it. The subjects are checked on the form's «s»
  postings wherever they stand.
- **Amount within the asset's scale in the dialog.** Every amount field of the entry dialog (the
  four simple tabs, the fee and «Розширена») refuses an amount with more decimal places than its
  asset's scale, when the asset has one: «Не більше 2 знаків після коми.». An amount kept unchanged
  from the entry being edited is accepted, so older entries stay editable. The API and imports keep
  accepting any amount within 18 decimal places: the asset's scale stays a display setting on the
  server (`domain-model.md`).

Not in this change: folder sums on «Рахунки» (the owner decided to keep full precision, as
`wallets-prices` says); the visual fixes of the same QA pass (`fix-qa-visual-polish`).

**UI (design + web):** no new screens or layouts; one new message under the amount fields and a
different summary and edit tab for reordered entries. No mockup.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-entries`: the entries screen and the entry dialog recognise a simple form whatever the
  posting order; the dialog refuses amounts finer than the asset's scale

## Impact

- **Module:** web only (`core/entries`: `entry-shape.ts`, `entry-form.ts`, the entry dialog);
  no server code, no contract, no migration
- **Isolation:** unchanged
- **Docs:** none (`domain-model.md` already says the scale is display only on the server)
