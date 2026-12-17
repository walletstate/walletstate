# Tasks

Web only: no mockup (no new layout), no contract and no server change.

## 4. Web

- [ ] 4.1 Unit tests first (`entry-shape.spec.ts`): the four exchange postings in every order give the same `shapeOf` values; a transfer with a fee and a spending in reversed order too; a fifth unknown posting or a duplicate conversion leg gives null
- [ ] 4.2 `shapeOf` matches by role, sign and asset; returns the «s» postings with the values
- [ ] 4.3 `formOf` checks the subjects on the matched «s» postings; unit tests: a reordered exchange with one subject on both holdings opens on «Обмін», one with a subject on a conversion leg does not
- [ ] 4.4 Unit tests (`entry-form.spec.ts`): 12,345 with scale 2 gives «Не більше 2 знаків після коми.»; 12,34 passes; no scale passes up to 18; an unchanged original value passes
- [ ] 4.5 `amountError` with the asset's scale and the original value; the dialog wires every amount field (simple tabs, fee, «Розширена») to its asset and re-validates on asset change; `entry.amountAssetScale` in `messages.uk.json`
- [ ] 4.6 Component test (`entry-dialog.spec.ts`): «An amount finer than the asset» blocks saving; «An older fine amount stays editable» saves

## 5. E2E

- [ ] 5.1 «A reordered exchange reads as an exchange» and «A reordered exchange opens on «Обмін»»: an exchange created through the API in a mixed order shows its path in «Операції» and opens on «Обмін»
- [ ] 5.2 «An amount finer than the asset»: the message shows under «Сума» and nothing is saved
- [ ] 5.3 `npm run check` and `npm run e2e` in `web/` pass; `node tools/check-migrations.mjs` passes

## 6. Docs sync

- [ ] 6.1 Archive the change with `/openspec-archive-change`
