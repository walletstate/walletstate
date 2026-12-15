# Операції

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/CnN4mfgd6QANrureSefuoE> — «WalletState — операції» |
| Approved version | `1795692066-d0df`, approved by the owner on 2026-11-26 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-entries` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Операції · широкий · світла: «Сьогодні» and «Вчора» lists of events, one row per event with its kind, its path and its amounts; the side bar with «Операції» between «Рахунки» and «Аналітика»; «Нова операція» in the top bar |
| `mockup/dialog-spending.html` | Нова операція · Витрата · світла: the entry dialog over «Операції», tab «Витрата» open, amount with the currency switch, account, category, date, description, tags |
| `mockup/dialog-exchange.html` | Нова операція · Обмін з комісією · темна: tab «Обмін» with «Віддаю» and «Отримую» pairs, the fee in its own pair, the preview of the derived postings («Конвертація» legs and the fee charged on top) |
| `mockup/dialog-advanced.html` | Розширена · незбалансовано · світла: the postings table with per-asset live sums («UAH −10,00 — не збалансовано»); «Зберегти» disabled |
| `mockup/entry-page.html` | Операція · рухи й історія · світла: the event page with «Редагувати» and «Видалити», its postings, the version history («Версія 2» current, «Версія 1» expanded) |
| `mockup/account-page.html` | Рахунок · залишки й реєстр · світла: balances at a date in both assets, the register with the balance after each posting, the asset filter «Усі · UAH · USD» |
| `mockup/accounts-balances.html` | Рахунки із залишками · темна: the account tree with non-zero balances per asset, tickers for an account with none, the name links to the account page |
| `mockup/dialog-conflict.html` | Редагування · операцію змінено · світла: the edit dialog over the event page with the banner «Поки ви редагували, операцію змінили (тепер версія 3)» and the reloaded current values |
| `mockup/events-empty-phone.html` | Операцій ще немає · телефон · світла: empty state with «Нова операція», the bottom bar with «Операції» active |
| `mockup/events-phone-dark.html` | Операції · телефон · темна: the phone list with the floating «Нова операція» and the bottom bar |
| `mockup/account-phone.html` | Рахунок · телефон · світла: the account at phone width with the balances at the top, the asset filter and the register |
| `mockup/delete-phone.html` | Видалити операцію · телефон · темна: the event page with the confirmation «Видалити операцію?» naming the consequence |

## Decisions shown in the mockups

- «Операції» is a new destination between «Рахунки» and «Аналітика». On the phone it is one of 5 items in the bottom bar.
- Event amounts: spending is neutral, income is green, transfers are muted. An event with postings in two assets shows two amounts (for example «Обмін»: `−91 900,00 ₴` and `+2 000,00 $`).
- Balances are neutral; the register shows the balance after each posting.
- The entry dialog has the tabs «Витрата», «Дохід», «Переказ», «Обмін», «Розширена».
- «Обмін» shows a preview of the derived postings before saving: the two «Конвертація» legs and the fee, which is charged on top of the exchanged amount.
- «Розширена» shows live per-asset sums and disables saving while any asset is unbalanced.
- Editing opens the tab of the entry's kind when its postings match that form; otherwise it opens «Розширена».
- A version conflict on save shows a banner and reloads the current version (`Версія 3` in the mockup); the person re-checks and saves again.
- Delete is confirmed by one dialog that names the consequence («…зникне з балансів і реєстрів», «Відновити її не можна; історія версій залишиться»). It does not ask to type a name: an event often has no name, and its version history stays. This is a deliberate deviation from the irreversible-action pattern.
- «Рахунки» shows the non-zero balance of each account per asset; an account with no movements shows its own assets as tickers; the name links to the account page.

## Gaps

- Not drawn: the «Дохід» and «Переказ» tabs of the entry dialog (as «Витрата» is drawn, they follow the same form; the transfer has an optional fee). The fee of the transfer is not shown.
- Not drawn: loading and error states, toasts, and the authors of versions in the history.
- Static screens: dialogs and the delete confirmation are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The dialog artboards (`dialog-spending`, `dialog-exchange`, `dialog-advanced`, `dialog-conflict`) carry a copy of the «Операції» or «Операція» markup behind them. The Artifact embeds those as live components (`<dc-import>`); in the snapshot they are inlined, so a later change to `main.html` or `entry-page.html` does not reach the dialog pages by itself.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in.
- The artifact's Google Fonts link is not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`. The artifact's stylesheet upload (`/_blob/3bc2ec2d41bc28e1c2fc53cd480ff10f`, a concatenation of `design/tokens/*.css`) is replaced by `../../styles.css`. Every class used in these pages is defined in `design/styles.css` and its imports (checked).
- Sample data differs between artboards: the events and balances on each screen are drawn independently and do not add up across screens.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Edited after approval

`restructure-navigation` (2026-11-26) edited this snapshot without a new artifact version:
«подія» → «операція» in every text, and the sidebar and phone bar of the approved shell
(`design/shell/`, nine destinations). Categories, subjects and assets screens show their own
destination instead of a «Рахунки» tab or Налаштування; the screens themselves are unchanged.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795692066-d0df` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
