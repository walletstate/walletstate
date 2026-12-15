# Виплати по рахунках

|                  |                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| Design Artifact  | <https://claude.ai/artifact/X7ZRF36x2Wr7Uu65dcchkR> — «WalletState — виплати по рахунках»              |
| Approved version | `1796579113-9ec7`, approved by the owner on 2026-12-06                                                 |
| Snapshot         | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width  |
| Change           | `openspec/changes/per-account-holding-payments`                                                        |

## Screens

| File                                  | Artboard                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mockup/main.html`                    | Об'єкти · облігація · світла: a bond held on three accounts (Mono ОВДП, Inzhur, ICU Broker) with the payout schedule split into parts per holding account: the coupon of 10 чер «до запису 2 з 3» expanded, its parts with units, net, payout account and status («записано ›», «прив'язано ›», «Записати / Прив'язати / Пропустити», «Налаштувати виплату», «Повернути»), the coupon and redemption of 9 гру «очікується», the closed coupon of 2025, and the skipped part |
| `mockup/instruments.html`             | Об'єкти · вкладка «Інструменти» · «До запису» · світла: the due list with one-part payments inline (deposit accrual with «Записати») and the multi-part coupon of ОВДП 238968 expanded into its parts, each with «Записати», «Прив'язати» or «Налаштувати виплату» and «Пропустити» |
| `mockup/record-part.html`             | Записати частину · діалог · темна: the record dialog for the Inzhur part over the bond page: units and the amount per unit, the net received on Inzhur, gross editable, net fixed at gross as no taxes are set, optional description |
| `mockup/link-dialog.html`             | Прив'язати операцію · діалог · світла: the link dialog over «Інструменти»: the computed amount 110,00 − 15,40 = 94,60 ₴, search, candidates from −5 to +15 days around the payment date, closest first, and the preview with editable gross and taxes; the difference of −0,50 ₴ is flagged |
| `mockup/payout-dialog.html`           | Налаштування виплат · діалог · світла: payout rules per holding account — Mono ОВДП to Mono Black, Inzhur «той самий рахунок» by default, ICU Broker «потрібен рахунок виплати» — with the income category «Купони» and the taxes (none withheld) |
| `mockup/holding-phone-dark.html`      | Виплата по рахунках · телефон · темна: the bond on a phone with the coupon of 10 чер «2 з 3», the parts with «Записати», «Прив'язати», «Пропустити» and «Налаштувати виплату», the recorded Mono part as «записано ›», and the later payments in grey |
| `mockup/link-phone.html`              | Прив'язати операцію · телефон · світла: the link sheet on a phone over the holding page: candidates with the closest first, the preview with the gross of 1 657,00 ₴ and «Прив'язати» |

## Decisions shown in the mockups

- A payment is split into parts, one per holding account. Each part has its own units, net, payout account and status. A payment with one part shows its actions inline; a multi-part payment expands in «До запису».
- A due part offers «Записати», «Прив'язати» (link to an existing bank operation) and «Пропустити». When the holding has no payout account for that part, the action is «Налаштувати виплату».
- «Повернути» restores a skipped part or a linked part. A recorded part reopens by deleting its entry; the page says so under the schedule.
- Payment status: «до запису N з M» while parts are open, «очікується» for future payments, «закрито» when all parts are recorded. Skipped parts are shown struck through and are excluded from the payment sum.
- Link dialog: candidates are taken from −5 to +15 days around the payment date, closest first, with search. The preview shows gross and taxes editable; taxes are kept as computed and gross = inflow + taxes. A difference from the computed net is flagged, and the difference goes into gross.
- Payout dialog: one row per holding account. «той самий рахунок» is the default when the account accepts UAH; an account that does not (ICU Broker) requires a payout account («потрібен рахунок виплати»).

## Gaps

- Not drawn: the empty state of «Інструменти», and the loading and error states. They follow `design/patterns` (`errors-states.html`).
- Not drawn: the «Записати» dialog for a deposit accrual and a coupon without parts; they follow the record dialog above.
- Static screens: dialogs are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- Mockup-local classes `.pr`, `.pay`, `.part`, `.disc`, `.acts`, `.lnk`, `.warn` and `.kv` are not in `design/components` yet. They are defined in each page's `<style>` and should move there when the row and the link dialog are built.
- The dialog artboards (`record-part.html`, `link-dialog.html`, `payout-dialog.html`) carry a copy of the page behind them (`main.html` or `instruments.html`). The Artifact embeds them as live components; in the snapshot they are inlined, so a later change to `main.html` or `instruments.html` does not reach those pages by itself.
- The artifact's stylesheet upload (`/_blob/9ab3bbdefee96c8c7061c817fa0d131f`, the bundled `design/tokens/*.css` without fonts) is replaced by `../../styles.css`. The artifact's Google Fonts link and its `project/ds/walletstate/tokens.json` are not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in. The record part dialog and the holding on the phone are drawn dark.
- The artifact's prototype links (`#`, and links between artboards) are plain links in the snapshot; the sidebar and the bottom bar do not navigate anywhere except between the pages of this snapshot.
- Sample data differs between artboards: amounts, rates and dates on each screen are illustrative and do not add up across screens (for example the Inzhur part is 1 657,00 ₴ on the schedule and 94,60 ₴ in the link dialog).
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1796579113-9ec7` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
