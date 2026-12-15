# Фільтри операцій

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/BJXYq2sdXVuVFTGrTAfeER> — «WalletState — фільтри операцій» |
| Approved version | `1796497624-6a75`, approved by the owner on 2026-12-05 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-entry-filters` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/entries-2000.html` | Операції · 2000 · колонка фільтрів: the register with the filter column (272 px) at the start of a 1176 px page container; the list keeps its tabular rows beside it, with the active-filter chips under the toolbar |
| `mockup/entries-1280-sheet.html` | Операції · 1280 · бічна шторка: below the column threshold the column is replaced by «Фільтри» with a count badge; the side sheet (360 px from the start edge) is open over a scrim |
| `mockup/entries-phone.html` | Операції · телефон · нижня шторка: the phone register with «Фільтри» in the toolbar; the filters open as a bottom sheet with «Готово» |
| `mockup/account-1440.html` | Рахунок · 1440 · фільтри реєстру: the account register (Проводки) with its filters in the side sheet only, no filter column |
| `mockup/filter-states.html` | Секції фільтрів · стани: the filter sections in their states — collapsed, open, active with a count, folder checked with its items checked and disabled, retired items marked «архів» and listed last |

## Decisions shown in the mockups

- Filter column: 272 px beside the list in a 1176 px page container. The list keeps at least 880 px for its tabular rows; below that the column leaves the page.
- Below the column threshold the toolbar shows «Фільтри» with a badge for the number of active filters. It opens a side sheet 360 px from the start edge over a scrim (from a 768 px window).
- On the phone the same filters open as a bottom sheet with a «Готово» action in its footer.
- The account page uses the sheet only; it never shows the filter column.
- Active filters are chips under the toolbar, one chip per selected value, each with a remove button.
- Filter sections, in order: Пошук, Період, Тип, Рахунки, Категорії, Активи, Об'єкти, Теги, Сума. A section with an active value opens and shows its count.
- Folder rows in a check tree: a folder that is checked shows its items checked and disabled (they are covered by the folder).
- Retired items are marked «архів» and listed last.

## Known gaps

- Mockup-local classes that become design-system classes in this change: `.has-filter-column`, `.list-area`, `.filter-panel`, `.filter-panel-head`, `.filter-section`, `.filter-section-head`, `.filter-section-body`, `.filter-count`, `.period-choice`, `.period-opt`, `.period-dates`, `.check-tree`, `.check-row`, `.check-group`, `.amount-range`, `.filters-btn`, `.filters-badge`, `.filter-scrim`, `.filter-sheet`, `.filter-sheet-side`, `.filter-sheet-bottom`, `.filter-sheet-scroll`, `.filter-sheet-foot`, `.sheet-grab`, `.ent-rows`, `.ent-row`, `.ent-name`, `.ent-tags`, `.ent-amts`, `.day-head`. Also used but not in `design/`: `.is-folder`, `.is-inherited`, `.chev`, `.muted`, `.section-title`, `.mock-note` (a caption class of the mockup only). They are not in `design/tokens/` or `design/components/` yet.
- The entry rows on `entries-2000.html`, `entries-1280-sheet.html` and `entries-phone.html` approximate the real tabular list from `design/page-layouts/`.
- Static screens: links are placeholders (`href="#"`). Open, close, focus, keyboard and scrim behaviour are described in the spec, not shown; the sheets are drawn open.
- Sample data is illustrative (amounts, dates, tags, account names) and does not add up across screens.
- The artifact's bundled stylesheet (`ds/walletstate/bundle.css`) is replaced by `../../styles.css`. The artifact's `support.js` and the DC runtime are dropped; each page contains only the artboard markup and its page-specific `<style>`.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1796497624-6a75` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
