# Активи гаманця

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/8Ef2bxyTgy8R8NNWDwomms> — «WalletState — активи гаманця» |
| Approved version | `1795641167-e151`, approved by the owner on 2026-11-25 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-wallet-assets` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Активи гаманця · широкий · валюта звітності · меню активу: «Валюта звітності» selector (UAH · Гривня, pill «Валюта звітності»), tree «Валюти», «Крипта», «ОВДП» with the own asset «Квартира на Подолі», «Нова папка», «Створити свій актив» (`btn-ghost`), «Додати з каталогу» (`btn-soft`), the menu open on «Долар» |
| `mockup/tree-phone.html` | Активи гаманця · телефон, light: the same tree at phone width, «Валюта звітності» above it, «Показати вимкнені» under the actions, «Нова операція» as the phone action |
| `mockup/disabled-dark.html` | Вимкнені показано · меню папки · відмова вимкнути валюту звітності · темна: «Вимкнено» rows (GBP, SOL) kept in place with «Увімкнути», the folder menu open, and the refusal «Гривню не можна вимкнути» |
| `mockup/catalogue-dialog.html` | Додати з каталогу · лише глобальні, wide, light: search, type filters («Фіатна валюта», «Криптовалюта», «Облігація», «Акція», «Фонд»), rows with «Увімкнено» / «Увімкнути», a row enabled in another wallet (GBP) shown as «вимкнено в гаманці», «Створити свій актив» and «Готово» |
| `mockup/settings-phone-dark.html` | Налаштувати актив · телефон · темна: bottom sheet for «USD» with the wallet name «Долар», the folder select, the icon as a ticker chip |
| `mockup/drag.html` | Перетягування активу · широкий · light: two frozen cases — into a folder (drop on «Валюти», the middle of the row), and between assets (accent line on «Долар» before/after; a folder is never a between-assets target) |
| `mockup/move-dialog.html` | Перемістити актив · діалог · темна: «Ethereum» to «Крипта», target list with «Верхній рівень», folders indented, «тут зараз» on the current folder, position select «Першим» / «Після …» / «Останнім» |
| `mockup/empty-phone.html` | Активів у гаманці ще немає · телефон, light: empty state with «Додати з каталогу» and «Створити свій актив» |
| `mockup/detail.html` | Деталі активу · у гаманці: «Долар США» card «У гаманці», enabled, with «Налаштувати», «Перемістити…», «Вимкнути», wallet name and folder, the global-asset note; plus the other state «HUF» not in the wallet, offering only «Увімкнути» |
| `mockup/account-picker.html` | Новий рахунок · вибір з активів гаманця, wide, light: the account dialog «У папці «Банки»» with the chip «USD · Долар» selected, the list of enabled wallet assets grouped by wallet folders with wallet names (Валюти: UAH, EUR; Крипта: BTC, ETH) |
| `mockup/delete-folder.html` | Видалити папку з активами · пояснення, wide, light: «Папку «Крипта» не можна видалити» with the list of 1 subfolder and 2 assets (the disabled SOL counted), only «Зрозуміло» |

## Decisions shown in the mockups

- The screen is the «Активи» destination (it was «Налаштування → Активи» when approved). Enabled assets of the wallet form a tree of folders; the global catalogue is added through «Додати з каталогу».
- The catalogue dialog lists only global assets. A custom asset («Свій актив») is created from «Створити свій актив» and is enabled at once; it is not offered in the catalogue.
- A newly enabled asset goes last at the top level; it can then be moved into a folder.
- Disabled is soft: a disabled asset keeps its folder, position and wallet name, and «Увімкнути» brings it back. It is shown as «Вимкнено» (rows of the disabled-shown view), which is not the «В архіві» of a retired global asset.
- A global asset archived in the catalogue stays enabled in the wallet and carries the «В архіві» mark.
- «Валюта звітності» is a selector with a pill on the reporting currency. It is optional (the reporting currency can be «Не вибрано»), any enabled asset of the wallet can be chosen, and the reporting currency cannot be disabled until another one is chosen or «Не вибрано» is set.
- Actions on an asset: «Налаштувати» (wallet name and folder), «Перемістити…» (folder and position), «Вимкнути». There is no delete for assets.
- The account dialog («Новий рахунок») picks only the enabled wallet assets, grouped by wallet folders with wallet names; the first chip is the default in forms.
- Drag rules: an asset drops into the middle of a folder row (becomes its last asset in it), or before/after another asset (top or bottom third of its row). Assets never land between folders, and folders never land between assets.
- Deleting a folder is refused while it holds anything; the explanation counts its subfolders and assets, disabled ones included, and offers only «Зрозуміло».
- The limit of 500 assets per wallet is in the notes of the canvas and is not drawn (see gaps).

## Gaps

- Not drawn: the 500-assets-per-wallet limit toast, the loading state and the load-error state. The same states as the folders snapshot apply (`design/folders/`).
- Static screens: menus and dialogs are drawn open; the drag is drawn as two frozen states. Behaviour, keyboard moves and the drag itself are in the spec.
- Sample data differs between artboards (the folder «Крипта» and the asset «Квартира на Подолі» appear only on some screens; the wallet's assets differ per screen).
- The icon is a ticker chip until icons exist (the icon picker is not drawn; the settings sheet says so).
- The mockups link the repo's `design/styles.css`; the Artifact's own component bundle (`ds/walletstate/components/bundle.css`) and its `tokens.css` were not copied, so their classes are assumed to match the repo tokens and components. Every class used in these pages is defined in `design/styles.css` (checked).
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Edited after approval

`restructure-navigation` (2026-11-26) edited this snapshot without a new artifact version:
«подія» → «операція» in every text, and the sidebar and phone bar of the approved shell
(`design/shell/`, nine destinations). Categories, subjects and assets screens show their own
destination instead of a «Рахунки» tab or Налаштування; the screens themselves are unchanged.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795641167-e151` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
