# Tasks

Web only: no mockup (no new layout), no contract and no server change.

## 4. Web

- [x] 4.1 Unit tests first (`entry-shape.spec.ts`): the four exchange postings in every order give the same `shapeOf` values; a transfer with a fee and a spending in reversed order too; a fifth unknown posting or a duplicate conversion leg gives null
- [x] 4.2 `shapeOf` matches by role, sign and asset; returns the «s» postings with the values
- [x] 4.3 `formOf` checks the subjects on the matched «s» postings; unit tests: a reordered exchange with one subject on both holdings opens on «Обмін», one with a subject on a conversion leg does not
- [x] 4.4 Unit tests (`entry-form.spec.ts`): 12,345 with scale 2 gives «Не більше 2 знаків після коми.»; 12,34 passes; no scale passes up to 18; an unchanged original value passes
- [x] 4.5 `amountError` with the asset's scale and the original value; the dialog wires every amount field (simple tabs, fee, «Розширена») to its asset and re-validates on asset change; `entry.amountAssetScale` in `messages.uk.json`
- [x] 4.6 Component test (`entry-dialog.spec.ts`): «An amount finer than the asset» blocks saving; «An older fine amount stays editable» saves

### Review round

- [x] 4.7 `amountError` takes a boolean `keepsOriginal` instead of the original value; `AmountLimits.originalOf` tells whether the typed amount equals (in either sign) any amount the edited version has in that asset, in any field
- [x] 4.8 The originals are a `computed` over the version being edited, so a conflict reload replaces them with the server's and re-validates the untouched amounts; component test «checks the untouched amounts against the version the conflict reload brought»
- [x] 4.9 The message is one unit per Ukrainian plural form, `entry.amountAssetScale.one/.few/.many/.other`, chosen with `Intl.PluralRules('uk-UA')` (a `$localize` message cannot hold an ICU plural), and `entry.amountAssetScale.zero` («Введіть ціле число.») for scale 0; unit test «words the limit in the plural form of the scale»
- [x] 4.10 An Exchange's `entryAmounts` returns the from asset (with the fee) first and the to asset second, whatever the order of the postings; unit test
- [x] 4.11 A transfer within one account no longer matches «Переказ» (it opens on «Розширена»); unit test
- [x] 4.12 More unit and component tests: a zero fee, a duplicate conversion leg or two candidates for a slot give no shape; a posting of another class gives none; an exchange inside one multi-currency account in a mixed order matches; an exchange amount and fee and an advanced line finer than their assets are refused; a completed unsorted entry with an untouched fine amount saves

## 5. E2E

- [x] 5.1 «A reordered exchange reads as an exchange» and «A reordered exchange opens on «Обмін»»: an exchange created through the API in a mixed order shows its path in «Операції» and opens on «Обмін»
- [x] 5.2 «An amount finer than the asset»: the message shows under «Сума» and nothing is saved
- [x] 5.3 Review round: the reordered exchange starts with the bought asset, its row shows «−4 100,00 ₴ +100,00 $» in that order and its dialog has the right accounts in «З рахунку» and «На рахунок»; the finer amount's message shows on blur and the wallet has no entries afterwards
- [x] 5.4 `npm run check` and `npm run e2e` in `web/` pass; `node tools/check-migrations.mjs` passes

## 6. Docs sync

- [x] 6.1 Archive the change with `/openspec-archive-change`
