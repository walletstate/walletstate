# Фонди й дивіденди

|                  |                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| Design Artifact  | <https://claude.ai/artifact/SUC2wpg3XJgwsr6KrfEpy9> — «WalletState — фонди й дивіденди»              |
| Approved version | `1795972587-f862`, approved by the owner on 2026-11-29                                                |
| Snapshot         | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change           | `openspec/changes/add-distributions`                                                                  |

## Screens

| File                                  | Artboard                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mockup/main.html`                    | Об'єкти · вкладка «Інструменти» · фонди · світла: «До запису» with a coupon, a fund payment (with «Записати») and a dividend, «Погашення», «Депозити», «Облігації», and «Фонди й акції» as a table with units, frequency, last payment per unit and the next payment («до запису» or «прогноз»)                                                                                             |
| `mockup/fund-holding-page.html`       | Фонд на об'єкті · графік і прогноз · світла: the fund summary (units held, last payment, frequency, payout account and withholding rates), the payment schedule with the due payment («Записати»), grey «прогноз» rows for the next 12 months, recorded rows as «записано ›» with the reinvested units, and the UAH period totals                                                          |
| `mockup/asset-fund-page.html`         | Актив-фонд · виплати · учасник · світла: the global fund asset INZHUR (type Фонд, ISIN in the identifiers) as a wallet member sees it; the announced payments (payment date, record date, amount per unit) are read-only with «Однакові для всіх власників · веде адміністратор»; a dashed variant for a wallet's own fund with no payments yet                                              |
| `mockup/distributions-dialog.html`    | Виплати · діалог · адмін · світла: the admin dialog over the global fund asset page: the frequency, the announced payments as editable rows (record date optional, pay date, amount per unit, currency), a row with the record date after the pay date flagged as an error, «Нова виплата» and «Прибрати виплати»                                                                         |
| `mockup/record-dialog.html`           | Записати виплату з реінвестуванням · темна: the payment dialog over the fund holding page: the gross amount and the withheld taxes, the net to «Mono Savings», the «Реінвестувати» switch with units, cost (not more than the net) and the account «ICU Broker», the leftover cash note, optional description                                                                              |
| `mockup/fund-phone.html`              | Фонд · телефон · світла: the fund holding on a phone: units, frequency, last payment and payout account, the schedule with the due payment «Записати», forecast rows in grey, recorded rows as «записано ›»                                                                                                                                                                              |

## Decisions shown in the mockups

- Distributions live on the asset: a `Fund` or `Stock` asset has a payment frequency and announced payments. Each payment has a pay date, an amount per unit, the payment asset and an optional record date.
- Global fund and stock assets are read-only in wallets. Administrators edit the announced payments on the admin asset page.
- A holding of a fund or a stock (`kind` Fund / Stock) counts units at the end of the record date. Payments before the purchase are hidden.
- Forecast rows («прогноз») repeat the last announced payment at the frequency for 12 months. They cannot be recorded; only announced payments can.
- Recording a distribution or a dividend can reinvest: units bought, cost not more than the net amount, and the account they go to. The reinvestment is in the same entry as the payment.
- The «Інструменти» tab lists «Фонди й акції» and shows distributions and dividends in «До запису».

## Gaps

- Not drawn: fund rows in the subjects tree and the «Налаштування виплат…» menu item and dialog. They follow the bonds snapshot (`design/bonds/`).
- Not drawn: the empty state of the «Інструменти» tab. Loading and error states follow `design/patterns` (`errors-states.html`).
- Static screens: dialogs are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The dialog artboards (`distributions-dialog.html`, `record-dialog.html`) carry a copy of the page behind them. The Artifact embeds them as live components; in the snapshot they are inlined, so a later change to `main.html` or `fund-holding-page.html` does not reach those pages by itself.
- The artifact's stylesheet upload (`/_blob/f929b3d0cb5228b008c464e12e68ee10`, the bundled `design/tokens/*.css` without fonts) is replaced by `../../styles.css`. The artifact's Google Fonts link and its `project/ds/walletstate` tokens are not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in. The record dialog is drawn dark.
- Sample data differs between artboards: amounts, rates and dates on each screen are illustrative and do not add up across screens.
- Links between artboards are kept as in the artifact: the «Записати» action on the fund rows opens the record dialog.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795972587-f862` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
