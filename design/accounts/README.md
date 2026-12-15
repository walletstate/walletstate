# Рахунки

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/QiGGDB1r2r6LvLES9w9vof> — «WalletState — рахунки» |
| Approved version | `1795630134-2477`, approved by the owner on 2026-11-25 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-accounts` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Рахунки, wide, light: «Новий рахунок» (`btn-soft`) and «Нова папка» (`btn-ghost`), the row menu open on «Mono White», a liability «Кредитка Mono» with its pill, read-only «Системні рахунки» block |
| `mockup/tree-phone.html` | Рахунки · телефон, light: «Новий рахунок» and «Нова папка» above the tree, «⋯» on every row, «Показати архівні» under the tree, «Нова операція» as the phone FAB |
| `mockup/expenses-archived.html` | Витрати · архівні показано, wide, dark: «Показати архівні» on, the retired «Доставка» dimmed with «В архіві», «Нова категорія» (`btn-soft`), the folder menu open on «Їжа» with «Нова категорія тут» |
| `mockup/account-dialog.html` | Новий рахунок, wide, light: name «mono black» taken («Рахунок з такою назвою вже є.»), type selector «Актив» / «Зобов'язання», folder select, ordered asset chips «UAH», «USD» with a search «eu» and its results |
| `mockup/edit-phone-dark.html` | Редагувати категорію, phone, dark: bottom sheet with name, fixed type «Витрата · тип не змінюється», folder, empty asset field («Будь-які»), tags |
| `mockup/drag.html` | Перетягування рахунку, wide, light: two frozen cases — into a folder (drop frame on «Архів», ghost «Privat Junior»), and before/after another account (accent line on «Mono Black»); a folder is never a between-accounts target |
| `mockup/move-dialog.html` | Перемістити рахунок, wide, dark: target list with «Верхній рівень», folders indented, «тут зараз» on the current folder; position select «Першим» / «Після …» / «Останнім» |
| `mockup/empty-phone.html` | Витрати порожні, phone, light: «Категорій витрат ще немає» with «Нова категорія» and «Нова папка» |
| `mockup/delete-folder.html` | Видалити папку з рахунками, wide, light: «Папку «Банки» не можна видалити» with the list of 2 subfolders and 1 account (retired counted), only «Зрозуміло» |

## Decisions shown in the mockups

- Three trees: «Рахунки», and «Доходи» and «Витрати» as the tabs of «Категорії». Each has its own folder tree; folder kinds are Accounts, Income and Expense.
- In a folder, subfolders come first, then accounts. Only assets and liabilities (and, through the API, equity) sit in the accounts tree;
  income and expense trees hold categories.
- Type pills: «Зобов'язання» on liabilities, «Капітал» for API-created equity accounts. Asset rows have no pill.
- On «Доходи» and «Витрати» the actions are «Нова категорія» (toolbar) and «Нова категорія тут» (folder menu). On «Рахунки» they are «Новий рахунок» and «Нова папка».
- Toolbar hierarchy: «Новий рахунок» is `btn-soft`, «Нова папка» is `btn-ghost`; «Нова операція» stays the one primary button per screen.
- The create dialog offers only «Актив» and «Зобов'язання», and the type selector appears only on create. The type is fixed afterwards.
- Supported assets (валюти й активи) are an ordered chip list: the first chip is the default in forms, an empty list means any asset.
- No external id field and no icon picker. The icon follows the type.
- Retired accounts are hidden unless «Показати архівні» is on; then they are dimmed and carry the «В архіві» pill. Retiring needs no confirmation; reactivation is from the same menu.
- The read-only «Системні рахунки» block (Конвертація, Початкові залишки, Нерозібране) sits below the accounts tree. System accounts have no menu and cannot be changed, moved or retired.
- Deleting a folder explains why it is refused: the explanation lists its subfolders and accounts, retired ones included, and offers only «Зрозуміло».
- Drag rules: an account drops into the middle third of a folder row (becomes its last account), or before/after another account. Accounts never land between folders, and folders never land between accounts.
- Name rules shown in the canvas notes: 1–64 characters, unique within the tab (case-insensitive, retired accounts included); up to 1000 accounts per tab; the server keeps the order and a new account goes last in its folder.

## Gaps

- Not drawn: the 1000-accounts-per-tab limit message, the loading state and the load-error state. The same states as the folders snapshot apply (`design/folders/`).
- Static screens: menus and dialogs are drawn open; the drag is drawn as two frozen states. Behaviour, keyboard moves and the drag itself are in the spec.
- Sample data differs between artboards (the folder «Архів» appears only on Drag; the accounts shown differ per screen).
- The retired row uses an inline `opacity: 0.6` on the row; there is no design-system class for a dimmed (retired) row yet.
- The mockups link the repo's `design/styles.css`; the Artifact's own component bundle (`ds/walletstate/components/bundle.css`) was not copied, so its classes are assumed to match the repo tokens and components.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Built

- A retired account is dimmed with `.tree-item.is-retired` and carries a «В архіві» pill next to its type pill; the row's name, pills and tickers live in `.tree-text` / `.tree-meta` / `.tree-tickers` (all in `design/tokens/components.css`, shown on the tree reference page). On a phone the tickers sit under the name.
- «Показати архівні» is one switch in the toolbar at every width; the phone mockup has it under the tree.
- Assets in the account dialog are reordered with ‹ › buttons on a chip (or Alt + arrow keys), not by dragging.
- The system rows use two new line icons, `swap` (Конвертація) and `flag` (Початкові залишки).
- The empty state of a tab has its buttons inside the card; once a tab has anything, the toolbar replaces them.

## Edited after approval

`restructure-navigation` (2026-11-26) edited this snapshot without a new artifact version:
«подія» → «операція» in every text, and the sidebar and phone bar of the approved shell
(`design/shell/`, nine destinations). Categories, subjects and assets screens show their own
destination instead of a «Рахунки» tab or Налаштування; the screens themselves are unchanged.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795630134-2477` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
