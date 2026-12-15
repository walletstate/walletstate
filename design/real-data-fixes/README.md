# Виправлення на реальних даних

|                  |                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| Design Artifact  | <https://claude.ai/artifact/DF3UkNMAEtvt6xa6XYDDVQ> — «WalletState — виправлення на реальних даних» |
| Approved version | `1796326453-cfc8`, approved by the owner on 2026-12-03                                                |
| Snapshot         | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change           | `openspec/changes/fix-real-data-ui`                                                                   |

## Screens

| File                              | Artboard                                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mockup/main.html`                | Рахунки · 1024 · світла: sums without trailing zeros, rows wrap instead of scrolling                                                                                                                                      |
| `mockup/accounts-phone.html`      | Рахунки · 375 · темна: the account tree on a phone, leaf rows with their details under the name                                                                                                                           |
| `mockup/income.html`              | Доходи і сторінка категорії · 1024 · світла: income categories read positive, the register dates carry the year when it is not the current one                                                                           |
| `mockup/assets.html`              | Активи · 1024 · світла: the reporting-currency card, a disabled NEAR asset that still has a balance shown dimmed with «Вимкнено»                                                                                         |
| `mockup/assets-phone.html`        | Активи · 375 · світла: the reporting-currency select under its description on the phone                                                                                                                                  |
| `mockup/advanced.html`            | Розширена · 1024 · світла · заповнені рухи: the advanced entry form with filled postings, each posting as a block                                                                                                        |
| `mockup/advanced-phone.html`      | Розширена · 375 · темна · порожня: the empty advanced entry on a phone, without «Баланс за активами» until an amount is entered                                                                                          |

## Decisions shown in the mockups

- Amounts of non-fiat assets drop trailing zeros; fiat amounts keep 2 digits. Computed values (net worth, folder sums, ≈ values) have no hidden digits.
- Tree rows: the name comes first at its own width. Details (pills, tickers, tags, balances, ≈ value) sit beside the name or wrap to a second line between whole items. No horizontal scroll.
- On the phone a leaf row (`.tree-leaf`) puts its details under the name, left-aligned. The whole leaf row opens its page.
- Income categories read positive on «Доходи» and on the category page. The ledger sign is kept in the API and in the entry postings.
- Register dates carry the year when it is not the current one.
- A disabled wallet asset that is still held on an account is shown dimmed with «Вимкнено». It is shown without «Показати вимкнені».
- «Валюта звітності»: the select keeps its own width beside the text; on the phone it sits under the text.
- Selects cut long values with «…».
- «Розширена»: each posting is a block: account (the widest field) and subject, then asset and amount, then tags with the placeholder «Теги». There is no column header.
- «Баланс за активами» appears only once an amount is entered.

## Gaps

- «Доходи» shows only the categories' balances: the tree has no folder sums or ≈ values today (valuation covers «Рахунки» only), so the folder sum and «≈ … · частково» drawn in `income.html` are not built. Sums on categories would be a change of their own.

- The artifact's Google Fonts link is not copied; fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- The artifact's uploaded stylesheet (`/_blob/315b1381cde0fdc8b95147d2df260c04`, the bundled design-system CSS) and its `project/ds/walletstate/tokens.json` are replaced by `../../styles.css`, which already holds this change's CSS.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in (`Рахунки · 375 · темна`, `Розширена · 375 · темна · порожня` are dark; the rest are light).
- Static screens: no interaction, focus or keyboard behaviour is shown. Links are placeholders (`href="#"`) as in the artifact.
- Sample data differs between artboards: amounts, rates and dates on each screen are illustrative and do not add up across screens.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`. Phone pages carry the viewport meta tag so the phone media queries apply.
- The artifact's Artifact runtime (DC script, `support.js`) is dropped; the snapshot pages contain only the artboard markup.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1796326453-cfc8` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
