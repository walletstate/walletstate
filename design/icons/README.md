# Іконки

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/GdNPjUBoDJm3uEsjzoh1GE> — «WalletState — іконки» |
| Approved version | `1795796952-d9a3`, approved by the owner on 2026-11-27 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-icons` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Категорія · пікер іконок · світла: the category dialog «Редагувати категорію» with the «Іконка» field and the picker open as a panel under it; groups «Для категорій» (with «Без іконки», the matching icons, the upload tile last) and «Інші»; footer «Вибрано: «продукти» · іконка гаманця» with «Редагувати» |
| `mockup/picker-states.html` | Пікер · пошук, порожньо, помилка · світла: search with matches («моно»), search with no results («xyz») keeping «Без іконки» and the upload tile, an empty library explaining the formats, an upload error shown inline above the groups with the selection kept |
| `mockup/upload-edit.html` | Пікер · завантаження й редагування · темна: the upload step (preview, file name, type and size, purpose from the form, keyword tag input, «Завантажити»); the edit step for a wallet icon (purpose toggle pills, keywords, the picture not changeable) |
| `mockup/trees.html` | Іконки в рядках · рахунки, активи, об'єкти · світла: the account tree with 20 px icons replacing the type glyph, the asset rows with the icon replacing the ticker chip, the subject rows; without an icon the old marker stays |
| `mockup/admin-icons.html` | Адмін · глобальні іконки · світла: «Іконки» in the admin navigation, filter by keyword and purpose, card grid (first keyword, purposes, other keywords), counter «76 із 1000», side panel to edit purposes and keywords, «Завантажити іконку» in the top bar, «Показати ще» |
| `mockup/picker-phone-dark.html` | Налаштувати актив · пікер · телефон · темна: the picker filling the bottom sheet with «Готово», round asset icons, «Вибрано: «біткоїн» · глобальна» |

## Decisions shown in the mockups

- The picker opens as a panel from the «Іконка» field, not as an inline grid: a wallet can have over a hundred icons.
- Order in the panel: keyword search; then the group «Для <purpose>» with «Без іконки» first, the matching icons, and the upload tile last; then «Інші».
- Footer: «Вибрано: <first keyword> · іконка гаманця» or «· глобальна»; «Редагувати» appears only for a wallet icon.
- The tooltip and accessible name of an icon is its first keyword; «Іконка» when it has none (shown on the admin card without keywords).
- Search with no results keeps «Без іконки» and the upload tile and explains why nothing matched. An empty library explains the accepted formats.
- An upload error shows inline above the groups and keeps the current selection.
- The limit message is «У гаманці вже 500 іконок.» (`IconLimitReached`).
- Upload step: preview, file name, type and size, the purpose taken from the form, keyword tag input (Enter or comma adds a keyword), «Завантажити». Uploading a picture that already exists only selects it.
- Edit step: purpose toggle pills and keywords; the picture cannot change.
- In rows the icon replaces the type glyph, the ticker chip or the subject chip: 20 px in trees, 30 px in lists. Without an icon the old marker stays.
- Asset icons are round in pickers and lists; other icons are rounded squares.
- Admin «Іконки» page: filter by keyword and by purpose, card grid, counter «N із 1000», side panel to edit purposes and keywords, «Завантажити іконку» in the top bar, «Показати ще».
- On the phone the picker fills the bottom sheet, with «Готово» to close it.

## Known gaps

- Not drawn: loading and error states of the admin page. They follow `design/patterns` (`errors-states.html`).
- Not drawn: the register and the account, asset and subject selects. They show the same glyph replacement as the trees.
- The admin upload dialog is not drawn separately; it reuses the picker's upload step.
- The pictures are placeholders: coloured squares with a line glyph standing for uploaded images. Their fills are fixed colours of the placeholders, not design tokens.
- The 500-icon limit is drawn as a caption in the «Файл не підходить» artboard, not as a separate state of its own.
- Static screens: dialogs and panels are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- Helper styles that are not in `design/styles.css` are kept inline in each page's `<style>` (the picker grid and cells, the group label, the search box and panel, the admin card grid, the 20 px and 30 px row icons).
- The artifact's stylesheet upload is replaced by `../../styles.css`. The artifact's Google Fonts link and its `project/ds/walletstate` tokens are not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- Sample data differs between artboards: names, counts and amounts are drawn independently and do not add up across screens.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Built differently from the mockups

- The picker panel opens inline under the «Іконка» field, not floating over the dialog, so it works the same in dialogs and bottom sheets. On wide screens choosing an icon closes it; on the phone it stays open until «Готово» (the phone artboard shows a full-sheet picker).
- While the library loads the picker says «Іконки завантажуються…»; if loading fails it shows an error with «Спробувати ще» instead of the empty-library note.
- A keyword error has its own text («Ключові слова: до 20, кожне до 32 символів, без повторів.»); «Файл не підходить…» is only for the file. After a failed upload the upload step stays open with the file and keywords.
- Account, asset and subject selects and the register show no marker today, so they show no icon either. The account, asset and subject pages show a 30 px icon in their header.
- On the admin page «Завантажити іконку» sits in the toolbar next to the filters, because the admin shell has no per-page action slot; the upload opens a dialog with purposes and keywords. At the cap it says «Глобальних іконок уже 1000.».

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795796952-d9a3` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
