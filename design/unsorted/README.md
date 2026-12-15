# Нерозібране

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/9hSVEMGT4Eyv365BUneRc6> — «WalletState — нерозібране» |
| Approved version | `1797266114-c428`, approved by the owner on 2026-12-14 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-imports-unsorted-and-matching` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/unsorted-1280.html` | Нерозібране · 1280: the «Розібрати» tab with the balance of «Нерозібране» per asset on top, the «Схоже на перекази» pairs and the «Черга» grouped by day |
| `mockup/two-partners-1280-dark.html` | Дві можливі пари · 1280 · темна: one outgoing half with two incoming partners; both pairs are shown, the second one carries «2 варіанти» |
| `mockup/unsorted-phone.html` | Нерозібране · телефон: the phone page of «Розібрати»; the direction icon is dropped and the row's button sits under the amount |
| `mockup/select-pair-1280.html` | Вибрано пару · 1280: two queue entries selected that form a pair; the bar names the future transfer and «Об'єднати» is enabled |
| `mockup/select-not-pair-1280-dark.html` | Вибрано не пару · 1280 · темна: two selected entries that are not a pair; the bar says why and «Об'єднати» is disabled |
| `mockup/select-not-pair-phone-dark.html` | Вибрано не пару · телефон · темна: the same selection on the phone |
| `mockup/merged-1280.html` | Об'єднані · 1280: the «Об'єднані» tab with merged transfers, when and by whom they were merged, and «Роз'єднати» on each |
| `mockup/toast-1280-dark.html` | Після об'єднання · 1280 · темна: the page right after a merge, with the toast that offers «Скасувати» |
| `mockup/merged-phone-dark.html` | Об'єднані · телефон · темна: the merged list on the phone |
| `mockup/empty-1280.html` | Усе розібрано · 1280: the queue is empty; «Операції» has no count |
| `mockup/entries-link-1280.html` | Операції з посиланням · 1280: the «Операції» page with the link to «Нерозібране» and its count while the queue is not empty |
| `mockup/entries-link-phone.html` | Операції з посиланням · телефон: the same link on the phone |
| `mockup/complete-spending-1280.html` | Завершити: витрата · 1280: the entry dialog «Завершити операцію» for an outgoing half; the side is filled, the category is empty and focused |
| `mockup/complete-income-1280-dark.html` | Завершити: дохід · 1280 · темна: the same dialog for an incoming half |
| `mockup/complete-spending-phone.html` | Завершити: витрата · телефон: the dialog on the phone |
| `mockup/merged-entry-1280.html` | Об'єднаний переказ · 1280: the entry page of a merged transfer with the card «Об'єднано з двох операцій» and «Роз'єднати» in the side column |
| `mockup/undo-1280-dark.html` | Роз'єднати · 1280 · темна: the confirmation of splitting a merged transfer; both halves are shown, later changes are mentioned only if there were any |
| `mockup/merged-entry-phone.html` | Об'єднаний переказ · телефон: the entry page of a merged transfer on the phone |

## Decisions shown in the mockups

- Two tabs: «Розібрати» with the number of entries in the queue, and «Об'єднані».
- The balance of «Нерозібране» per asset is on top of «Розібрати», with a line explaining the sign: plus means money went out and it is not known where it went; minus means money came in and it is not known where it came from.
- «Схоже на перекази» lists proposed pairs: the outgoing half comes first and the incoming half last. Each pair has «Не пара» and «Об'єднати». Below it, «Черга» is grouped by day. The entries of a proposed pair are in the queue too.
- A half with two possible partners shows both pairs. The second pair carries «2 варіанти» with an explanation. Merging one of them removes the other.
- Two queue entries can be selected. The bar above the queue names the future transfer, or says why the two entries are not a pair; «Об'єднати» is disabled in the second case. While two entries are selected, the other checkboxes are disabled.
- «Завершити» opens the existing entry dialog, titled «Завершити операцію», with the known side filled in. The category is empty and focused.
- A merged transfer shows its accounts, time and sum, when it was merged, and either «автоматично» or who merged it. Each one has «Роз'єднати».
- The entry page of a merged transfer has a card «Об'єднано з двох операцій» with «Роз'єднати» in the side column. The confirmation shows both halves and mentions later changes only if there were any.
- After a merge, a toast offers «Скасувати». While the queue is not empty, «Операції» links to the page with a count.
- On the phone the direction icon of a row is dropped, and the row's button sits under the amount.

## Known gaps

- Sample data is illustrative (amounts, accounts, dates, names). It is not a real wallet and does not add up across screens.
- The entry page boards set the detail columns (2fr / 1fr) locally, because `.page-detail`'s own container query does not apply to itself.
- The selection boards show the page scrolled to the queue, so the balance and the pairs above it are not visible there.
- Loading and error states are not drawn; they use the shared States components.
- Mockup-local classes start with `un-`. They are not in the design system; the web implements these parts with the shared components.
- Static pages: links are placeholders (`href="#"`), and the interactions (tabs, checkboxes, the selection bar, the dialog, the toast's undo) are described in the spec, not shown.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.
- The artifact's bundled stylesheet (`ds/walletstate/bundle.css`) is replaced by `../../styles.css`. The artifact's `support.js`, the DC runtime and the artboard scripts are dropped; each page contains only the artboard markup and its page-specific `<style>`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1797266114-c428` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
