# Облігації

|                  |                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| Design Artifact  | <https://claude.ai/artifact/Hb1xfEf2x3TZAdvGZDqWQA> — «WalletState — облігації»                       |
| Approved version | `1795953371-dbf6`, approved by the owner on 2026-11-29                                               |
| Snapshot         | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change           | `openspec/changes/add-bond-terms`                                                                    |

## Screens

| File                                  | Artboard                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mockup/main.html`                    | Об'єкти · вкладка «Об'єкти» · світла: the subject tree with the «Депозити» and «ОВДП» groups, bond rows showing the units held and the coupon date, a subject without bond terms («без налаштувань виплат»), the tabs «Об'єкти» and «Інструменти» with the count of due items, and the open subject menu with «Налаштування виплат…» |
| `mockup/instruments-tab.html`         | Об'єкти · вкладка «Інструменти» · світла: «До запису» (due coupons and deposit accruals with «Записати»), «Погашення» for the next 60 days, «Депозити» and «Облігації» tables sorted by maturity; the bond table shows quantity, face value, maturity and next payment |
| `mockup/holding-page.html`            | Облігація на об'єкті · графік виплат · світла: the bond summary (units held across accounts, face value, maturity, payout account), the payout schedule (due coupon with «Записати», forecast rows in grey labelled «прогноз», recorded rows linking to the entry «записано ›»), the period report for UAH, and the «Налаштування виплат» action |
| `mockup/asset-bond-page.html`         | Актив-облігація · умови · учасник · світла: the global bond asset UA4000238968 (type Облігація, ISIN in the identifiers) as a wallet member sees it; the bond terms (face value, issue and maturity dates, the coupon and redemption schedule per unit) are read-only with «Однакові для всіх власників · веде адміністратор»; where payouts and taxes go is set on the holding |
| `mockup/bond-terms-dialog.html`       | Умови облігації · діалог · адмін · світла: the admin dialog over the global bond asset page: face value and currency, issue and maturity dates, the coupon generator (annual rate, payments per year, dates counted back from maturity), editable coupon rows per unit, the redemption line, «Прибрати умови» |
| `mockup/payout-dialog.html`           | Налаштування виплат · діалог · світла: the payout settings of a bond holding — the bond (read-only), the payout account, the income category for coupons, and the tax rows (name, rate, category) |
| `mockup/record-dialog.html`           | Записати погашення · темна: the redemption dialog over the bond holding page: units written off from every holding account at the end of the day before maturity (Mono Savings −20, ICU Broker −10), the amount computed from the face value and editable, the net to «Mono Savings» recorded as an exchange through «Конвертацію», optional description |
| `mockup/holding-phone-dark.html`      | Облігація · телефон · темна: the bond holding on a phone: units and face value, maturity, units per account, the payout account, the schedule with the due coupon «Записати», forecast rows in grey, recorded rows as «записано ›»; payments before the purchase are not shown |
| `mockup/instruments-phone.html`       | Вкладка «Інструменти» · телефон · світла: the tabs, «До запису», «Погашення», «Депозити» and «Облігації» as lists on a phone |

## Decisions shown in the mockups

- The «Депозити» tab became «Інструменти» (`/subjects/instruments`) with «До запису», «Погашення», «Депозити» and «Облігації». The tab label shows the count of due items.
- A bond holding is a subject (`kind` Bond) linked to a bond wallet asset, with payout settings: the payout account, the income category for coupons and the taxes withheld.
- Bond terms live on the asset. Global bond assets are read-only in wallets; administrators edit the terms on the admin asset page.
- The payout schedule counts units across all accounts at the end of the day before the payment. Payments before the purchase are hidden.
- A redemption is recorded as an exchange that takes units from every holding account.

## Gaps

- Not drawn: a separate record-coupon dialog. It has the same shape as the deposit accrual record dialog (gross, per-tax amounts, net, description).
- Not drawn: the empty state of the «Інструменти» tab.
- Not drawn: loading and error states. They follow `design/patterns` (`errors-states.html`).
- Static screens: dialogs are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The dialog artboards (`payout-dialog.html`, `bond-terms-dialog.html`, `record-dialog.html`) carry a copy of the page behind them. The Artifact embeds them as live components; in the snapshot they are inlined, so a later change to `main.html` or `holding-page.html` does not reach those pages by itself.
- The artifact's stylesheet upload (`/_blob/09c0ba5ac292c081c1aa4d1b3334dbf2`, the bundled `design/tokens/*.css` without fonts) is replaced by `../../styles.css`. The artifact's Google Fonts link and its `project/ds/walletstate` tokens are not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in. The record dialog and the bond holding on the phone are drawn dark.
- Sample data differs between artboards: amounts, rates and dates on each screen are illustrative and do not add up across screens.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795953371-dbf6` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
