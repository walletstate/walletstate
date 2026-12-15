# Об'єкти

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/JQnYZdBS9kncF5eYUXJqGZ> — «WalletState — об'єкти» |
| Approved version | `1795707024-df8a`, approved by the owner on 2026-11-26 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-subjects` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Об'єкти · широкий · світла: «Рахунки» with the fourth tab «Об'єкти», a folder tree (folder kind `Subjects`) with subjects, each with its link (asset ticker or account name) shown next to the name; «Нова папка» and «Новий об'єкт» above the tree; «Показати архівні» switch |
| `mockup/subject-dialog.html` | Новий об'єкт · назва зайнята · світла: the dialog over «Об'єкти» with the name taken under its field, folder, the optional link («Нічим» / «Активом» / «Рахунком», reference only), tags |
| `mockup/subject-page.html` | Об'єкт · цей рік по місяцях · світла: the subject page for the current year, per-asset income, expenses and result from categories, the period × category table by month, «Рух по рахунках» below it as a separate block |
| `mockup/subject-page-all.html` | Об'єкт · увесь час по роках, два активи · темна: the period «Увесь час» by years, two assets (UAH and a bond ticker), «Рух по рахунках» per asset, no conversion between them |
| `mockup/entry-spending.html` | Нова операція · Витрата з об'єктом · світла: tab «Витрата» with the optional «Об'єкт» field under the category |
| `mockup/entry-advanced.html` | Розширена · об'єкт у рядку · темна: the postings table with an «Об'єкт» column per posting; an empty subject shows «Без об'єкта» |
| `mockup/entry-page.html` | Операція · об'єкти на рухах · світла: the event «Обмін» with its postings; each posting shows its subject as a link («ОВДП 238992»); the «Конвертація» legs have none |
| `mockup/subjects-empty-phone.html` | Об'єктів ще немає · телефон · світла: empty state with «Новий об'єкт» and «Нова папка», the bottom bar with «Рахунки» active |
| `mockup/subjects-phone-dark.html` | Об'єкти · телефон · темна: the phone tree with the archived switch, a subject in the archive shown muted with the «В архіві» tag, the floating «Нова операція» |
| `mockup/subject-page-phone.html` | Об'єкт · телефон · світла: the subject page at phone width; the period table becomes a list |

## Decisions shown in the mockups

- «Об'єкти» is a destination of its own (it was the fourth tab of «Рахунки» when approved). It is a folder tree like «Рахунки», with the folder kind `Subjects`; there is no separate «вид» (kind) switch.
- The link of a subject (an asset ticker or an account name) is shown next to its name in the tree and on the subject page. It is reference only: it does not add postings to the subject and does not pull the account into it.
- The subject page shows, per asset, income, expenses and result, computed from categories only. The period × category table shows months (this year) or years (all time). «Рух по рахунках» (movements on accounts) is shown separately and is not part of the result.
- No currency conversion and no yield (дохідність) until prices exist; the page says so in a note.
- On the phone the period table becomes a list.
- The entry dialog has an optional «Об'єкт» on the simple tabs («Витрата», «Дохід», «Переказ», «Обмін»); «Розширена» has an «Об'єкт» column, one subject per posting.
- In simple forms the subject goes on the category posting (spending and income), or on both sides and the fee of a transfer or exchange. It never goes on the «Конвертація» legs of an exchange.
- The entry page shows the subject of each posting as a link to the subject page.

## Gaps

- Not drawn: shops and counterparties. They are tags (`add-tags`), not subjects.
- Not drawn: a posting list of a subject and a «Операції» filter by subject. Both come with a later change.
- Not drawn: the «Переказ» and «Дохід» tabs of the entry dialog as separate artboards. They follow the «Витрата» form; the subject goes on both sides of a transfer's fee.
- Not drawn: loading and error states, toasts, and the empty state of a subject page.
- Static screens: dialogs are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The dialog artboards (`subject-dialog`, `entry-spending`, `entry-advanced`) carry a copy of the «Об'єкти» markup behind them. The Artifact embeds it as a live component (`<dc-import>`); in the snapshot it is inlined, so a later change to `main.html` does not reach those pages by itself.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in.
- The artifact's stylesheet upload (`/_blob/03ce9b599d9a02b338f1adc826efb8dc`, the bundled `design/styles.css`) is replaced by `../../styles.css`. The artifact's Google Fonts link and its `project/ds/walletstate` tokens are not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- Sample data differs between artboards: the subjects and amounts on each screen are drawn independently and do not add up across screens.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Edited after approval

`restructure-navigation` (2026-11-26) edited this snapshot without a new artifact version:
«подія» → «операція» in every text, and the sidebar and phone bar of the approved shell
(`design/shell/`, nine destinations). Categories, subjects and assets screens show their own
destination instead of a «Рахунки» tab or Налаштування; the screens themselves are unchanged.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795707024-df8a` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
