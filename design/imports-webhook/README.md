# Імпорт · джерела

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/BiazXG5m8RP8DniREjGQwf> — «WalletState — імпорт: джерела» |
| Approved version | `1797012197-f628`, approved by the owner on 2026-12-11 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-imports-webhook` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Імпорт · джерела · світла (1280×640): the sidebar with «Імпорт» active; the tabs «Джерела» with 3, «Мапери» with 3 and «Довідники» with 4; the list of sources «Mono Black», «Mono ФОП» (3 очікують) and «Mono White (старий)» with its state pills |
| `mockup/new-source-dark.html` | Нове джерело й порожній стан · темна (1280×1080): the empty state «Джерел ще немає»; the new-source form with the mapper, the dedup key picker with «Хеш рядка» selected, «Коли записувати» and the active switch |
| `mockup/source.html` | Джерело Mono ФОП · очікують · світла (1440×1260): the webhook address with «Копіювати» and «Новий секрет»; the dedup key «Поле» with `id`; the status pills with «Очікують · 3» on; the selection bar; the pending items with «Очікує» pills and their notes; «Видалити джерело» |
| `mockup/source-all-dark.html` | Джерело · усі елементи й доставки · темна (1280×1240): all status pills with counts; per-status notes (interrupted commit, duplicate key, skip reason, ledger problem, entry link); the deliveries list with counts and «Не читається» |
| `mockup/dialogs.html` | Діалоги: новий секрет, доставка, перемапити, видалення (1440×760): «Новий секрет?» to confirm; the raw delivery dialog with pretty-printed JSON; «Перемапити джерело?»; the refused delete with «Вимкнути джерело» |
| `mockup/phone-dark.html` | Джерело · телефон · темна (390×844): the settings collapsed to a summary card with «Змінити»; the tabs «Елементи» and «Доставки»; the bottom selection bar «Вибрано 2 · Відхилити · Записати» |

## Decisions shown in the mockups

- «Джерела» is the first tab of /imports; the page has the tabs «Джерела», «Мапери» and «Довідники», each with a count.
- The dedup key is picked from four variants: «Поле», «Кілька полів», «Хеш рядка» and «Хеш доставки». A new source defaults to «Хеш рядка». A row whose key the source already has is not written a second time.
- The webhook address is shown only after the source is saved («Адреса вебхука з’явиться після збереження»). It has «Копіювати» and «Новий секрет»; a new secret asks for confirmation, and the old address stops receiving data at once.
- The status filter is a row of pill filters with counts; the source opens on «Очікують» when there are pending items.
- The selection bar reads «Вибрано N · Відхилити · Записати». «Записати всі» and «Перемапити» sit in the card head.
- Status pills: «Очікує» in the accent colour, «Записується» in warn, «Записано» in pos, «Помилка» in neg, and «Пропущено», «Дублікат» and «Відхилено» neutral.
- Per-status notes: a skip gives its reason («Рахунок не знайдено» with the hint to add the card and remap); a ledger problem is named («Рахунок Mono Black не приймає USD»); a duplicate names the key and the earlier item; an interrupted commit tells the user to check the journal and reject the item if the operation exists; a written item links to its entry.
- The deliveries list shows each delivery with its item count and outcome; an unreadable one is «Не читається».
- The raw payload dialog pretty-prints the JSON.
- Deleting a source that has written operations is refused with a message; the way out is «Вимкнути джерело», which keeps the history.
- On the phone the settings are a summary card, and the items and deliveries are two tabs; selection actions sit in a bottom bar.

## Known gaps

- Not drawn: the «Кілька полів» and «Хеш доставки» dedup variants. They are listed in the picker only.
- Not drawn: the loading and error states of the sources list and the items. They follow `design/patterns` (`errors-states.html`).
- Static screens: menus, tabs, filters and sticky areas are drawn at rest; focus, keyboard, the move between phone tabs and the confirm flows' transitions are not shown. Behaviour is in the spec.
- Sample data differs between artboards: source names, item ids, amounts and accounts are drawn independently and do not add up across screens (for example, the Mono ФОП items on `source.html` and the Mono Black delivery in the dialogs).
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.
- The artifact's stylesheet `ds/walletstate/bundle.css` is replaced by `../../styles.css`, and its Google Fonts link is not copied; the fonts come from `design/tokens/fonts.css`.
- The Artifact's runtime wrapper (`x-dc`, `support.js` and the per-artboard runtime script) is not copied; the artboard markup is copied as it is.
- The classes `.im-meta`, `.it-table`, `.it-key`, `.it-note`, `.neg`, `.sel-bar` and `.url-box` are page-specific and live in each page's `<style>`, not in `design/tokens/components.css`.
- The source of this snapshot was read at artifact version `1797013365-6180`, served after the approval. Its artboard files and `canvas.json` are byte-for-byte the ones published as `1797012197-f628`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1797012197-f628` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
