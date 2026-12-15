# Теги

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/DQ9bdBu5U3wRZzixrUuK5U> — «WalletState — теги» |
| Approved version | `1795867934-36fc`, approved by the owner on 2026-11-28 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-tags` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Операції · фільтр за тегом · світла: the «Тег» button and the accent chip «Тег trip=lviv» with its clear button; the popover with the «Ключ» field and the values list, «Будь-яке» first; entries with their tags, a row matched through a posting shows the posting tag with «на русі «Продукти»» |
| `mockup/tag-input.html` | Поле тегів · підказки ключів і значень, теги записів · світла: key mode (keys containing the text, keys already on the account greyed and last, sample values as hint) and value mode after «=» with counts |
| `mockup/register.html` | Сторінка рахунку · реєстр з фільтром · темна: the account page with the filter chip, rows marked «операція» or «рух», the real running balance on each row |
| `mockup/trees.html` | Рахунки й Об'єкти · фільтр дерева · світла: the account tree filtered by `bank=mono` with matches and their folder path expanded; the subject list filtered by key `city` and the key picker |
| `mockup/empty.html` | Порожні стани з фільтром · сторінка операції · світла: empty states for entries, categories and the «Тег» button states; tags on an entry page as buttons; the picker message when the wallet has no tags |
| `mockup/phone-dark.html` | Операції · фільтр · телефон · темна (390×844): the filter as a bottom sheet with «Готово» |

## Decisions shown in the mockups

- The filter is a «Тег» button (soft) with an accent chip `Тег key=value` and a clear button. Without a filter only the button shows.
- The popover has a «Ключ» field and a values list with «Будь-яке» first; a key without a value filters on any value.
- On the phone the popover is a bottom sheet with «Готово»; it has its own «Скинути».
- The filter is kept in the address as `?tag=`, so a filtered page can be shared and reopened.
- Rows of «Операції» show the entry's tags and, when the entry matched through a posting, that posting's tag with «на русі «<account>»».
- On the account register each row marks its tags as «операція» (the entry's tag) or «рух» (a posting's tag). The balance stays the real running balance, not the sum of the filtered rows.
- Tag input suggestions. Key mode: keys containing the typed text; keys the entity already has are greyed and last; sample values show as a hint. Value mode, after «=»: values with the count of accounts that have them.
- On the advanced entry form («Розширена») each posting row gets its own tag input with suggestions from posting tags. The simple tabs do not show or change posting tags.
- The tree filter keeps the matching items and the folder path to them expanded, hides the system accounts («Готівка», «ПриватБанк» and «Системні рахунки» in the artboard), and turns drag and drop off while a filter is on. «Перемістити…» stays in the menu.
- Empty states: «Немає операцій з цим тегом», «Немає категорій з цим тегом», «Немає рахунків з цим тегом», «Немає об'єктів з цим тегом», each with «Скинути фільтр». The tag itself is searched on the entry and its postings.
- Tags on rows and on pages are buttons; clicking one applies that filter.
- When the wallet has no tags yet, the popover says «У гаманці ще немає тегів. Додайте їх у рахунках, об'єктах чи операціях.»

## Known gaps

- Not drawn: the subject page and the rest of the account dialog's fields. Only the account dialog's tag input is drawn (in `tag-input.html`).
- Not drawn: the loading and error states of the tag list. They follow `design/patterns` (`errors-states.html`).
- Static screens: the popover and the bottom sheet are drawn open over their pages; focus and keyboard behaviour are not shown. Behaviour is in the spec.
- Sample data differs between artboards: names, counts and amounts are drawn independently and do not add up across screens.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.
- The artifact's stylesheet upload is replaced by `../../styles.css`, and its Google Fonts link is not copied; the fonts come from `design/tokens/fonts.css`.
- The tag classes used by these pages (`.tag-filter-chip` — removed in `add-page-layouts`, where the active-filter row `ws-active-filters` replaced it, so these pages no longer style that chip — `.tag-filter-bar`, `.tag-filter-pop`, `.tag-list`, `.tag-link`, `.tag-src`, `.tag-suggest`, `.tag-posting`, `.tag-sheet`, `.tag-option` and a few more) live in `design/tokens/components.css`. The artifact's own names `.filter-chip`, `.row-tags`, `.tag-btn`, `.pop`, `.sugg` are renamed there.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795867934-36fc` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
