# Депозити

|                  |                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| Design Artifact  | <https://claude.ai/artifact/67RPRQKMp2Nmu9DwHzxQc3> — «WalletState — депозити»                       |
| Approved version | `1795786372-ac67`, approved by the owner on 2026-11-27                                               |
| Snapshot         | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change           | `openspec/changes/add-deposit-terms`                                                                 |

## Screens

| File                               | Artboard                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mockup/subjects-tree.html`        | Об'єкти · вкладка «Об'єкти» · світла: the subject tree with deposit rows showing the rate (`pill-accent`) and the maturity in the row («до 6 бер 2027»), the non-deposit «Скарбничка» with «без ставки», the tabs «Об'єкти» and «Депозити» with the count of due accruals, «Показати архівні», the note on what a deposit is                                                            |
| `mockup/deposits-tab.html`         | Об'єкти · вкладка «Депозити» · світла: «До запису» (due accruals with «Записати»), «Погашення» for the next 60 days, «Усі депозити» table (rate, term, balance, next accrual); the date chip does not wrap                                                                                                                                                                              |
| `mockup/deposit-page.html`         | Депозит · умови й графік нарахувань · світла: the terms summary (rate, term and renewal, credit period and where it goes, taxes), the accrual schedule (due row with «Записати», forecast rows in grey labelled «прогноз», recorded rows linking to the entry «записано ›», «Показати ще» for older recorded periods), the period segmented control and the subject report for the year |
| `mockup/terms-dialog.html`         | Умови депозиту · діалог · світла: the dialog over «Об'єкти»; read-only deposit account, asset, opening date, term with auto-renew, rate-history rows with «Прибрати ставку» and «+ Нова ставка», interest period, day-count basis, capitalize or payout, income category, tax rows prefilled from the most recently changed deposit, «Прибрати умови»                                   |
| `mockup/record-dialog.html`        | Записати нарахування · темна: the dialog over the deposit page; editable gross and per-tax amounts, the net with its target account («На рахунок «Mono депозит березень»»), default description «Відсотки · Депозит Mono березень · листопад 2026», the note that the subject goes on income and tax postings                                                                           |
| `mockup/deposit-phone-dark.html`   | Депозит · телефон · темна: terms card, the schedule as a list with the due period highlighted and «Записати», forecast rows in grey, recorded rows as «записано», the report, the floating «Нова операція»                                                                                                                                                                              |
| `mockup/deposits-tab-phone.html`   | Вкладка «Депозити» · телефон · світла: the tabs, «До запису», «Погашення · 60 днів», «Усі депозити» as a list                                                                                                                                                                                                                                                                           |
| `mockup/record-no-rate-phone.html` | Без ставки · записати · телефон · світла: a savings subject without a rate; the period sum is not computed; the bottom sheet asks for the gross amount («Обов'язково, коли немає ставки.»)                                                                                                                                                                                              |

## Decisions shown in the mockups

- A deposit is a subject with deposit terms (`kind` Deposit), linked to its deposit account (the account holding the money). Its tree row shows the rate and the maturity.
- «Об'єкти» has two tabs: «Об'єкти» (`/subjects`, the tree) and «Депозити» (`/subjects/deposits`). The «Депозити» tab label shows the count of due accruals.
- The «Депозити» tab has «До запису», «Погашення» for the next 60 days, and «Усі депозити». The date chip never wraps.
- The subject page shows a terms summary, the accrual schedule and the subject report. The schedule lists the due period first with «Записати», then the forecast in grey labelled «прогноз», then recorded periods linking to their entry; older recorded periods sit behind «Показати ще».
- The terms dialog has rate-history rows. Tax rows are prefilled from the most recently changed deposit. «Прибрати умови» removes the terms, and the deposit account is read-only.
- The record dialog has editable gross and per-tax amounts. The net is shown with its target account. The default description is «Відсотки · <subject> · <month year>».
- A period without a rate asks for the gross amount in the phone bottom sheet, because the amount cannot be computed.

## Gaps

- Not drawn: the empty state of the «Депозити» tab.
- Not drawn: loading and error states. They follow `design/patterns` (`errors-states.html`).
- Not drawn: the payout variant of the record dialog (the net goes to the payout account instead of the deposit account).
- Not drawn: the subject menu item «Умови депозиту…» (the dialog is drawn; the menu that opens it is not).
- Static screens: dialogs are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The dialog artboards (`terms-dialog.html`, `record-dialog.html`) carry a copy of the page behind them. The Artifact embeds them as live components (`<dc-import name="Main">`, `<dc-import name="DepositPage">`); in the snapshot they are inlined, so a later change to `subjects-tree.html` or `deposit-page.html` does not reach those pages by itself.
- The artifact's stylesheet upload (`/_blob/d2c411fb5b91b64e9ac07960adcec3b6`, the bundled `design/tokens/*.css` without fonts) is replaced by `../../styles.css`. The artifact's Google Fonts link and its `project/ds/walletstate` tokens are not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in. The deposit page inside the record dialog is drawn dark, as its dialog is.
- Sample data differs between artboards: amounts, rates and dates on each screen are illustrative and do not add up across screens.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795786372-ac67` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
