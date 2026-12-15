# Аналітика

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/5rVmCKJhEqoqfTTkZzqkeS> — «WalletState — аналітика» |
| Approved version | `1797115326-eae3`, approved by the owner on 2026-12-13 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-analytics-queries` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/analytics-1600.html` | Аналітика · 1600 · з колонкою фільтрів: the page with the filter column (272 px) at the start of the page container and the summary, «Витрати» and «Доходи» tables beside it; the period and comparison controls sit above the tables |
| `mockup/analytics-1280-no-comparison.html` | Аналітика · 1280 · без порівняння: the same page with «Порівняти з» set to «Без порівняння»; the compared and difference columns are gone |
| `mockup/analytics-1280-dark-custom-dates.html` | Аналітика · 1280 · свої дати · темна: dark theme; «Порівняти з» is «Свої дати» with the two dates of the compared period |
| `mockup/analytics-phone.html` | Аналітика · телефон: the phone page with «Порівняти: попередній період» above the summary; each row shows the compared sum and the percentage under the sum |
| `mockup/analytics-empty.html` | Аналітика · 1280 · порожньо: a period and filters with no income or expense; the page shows the empty state with «Скинути фільтри» |
| `mockup/analytics-no-previous.html` | Аналітика · 1280 · немає попереднього періоду: an open-start period («з 01.01.2026»); the page says there is no previous period and only the summary card is drawn |

## Decisions shown in the mockups

- One page with a summary per asset, then «Витрати» and «Доходи» as folder trees in the wallet's category order.
- Several assets stack as lines in one row of a summary or table cell; amounts are never converted to a single currency.
- A category sum is a link to «Операції» for the same period and filters. Folder sums and totals are not links.
- Differences are neutral in colour. «—» is shown when the compared sum is zero, so no percentage is computed.
- Only a positive result is green.
- A retired category is marked «архів» and is shown when either period has sums.
- Without a comparison the compared and difference columns are removed; the summary keeps only the period sums and the result.
- On the phone the compared sum and the percentage sit under the sum, not in separate columns.
- A period with an open end has no previous period, and the page says so («Для періоду без початку чи кінця немає попереднього. Щоб порівняти, виберіть «Свої дати».»).

## Known gaps

- Sample data is illustrative (amounts, categories, accounts, dates). It is not a real wallet and does not add up across screens.
- All categories use one icon; the artboards do not show per-category icons.
- The phone's bottom navigation bar is not drawn.
- The filter sheet is not redrawn here; the filters are the ones from `design/entry-filters/`. The phone's «Фільтри» button is shown in the toolbar only.
- The NoPrevious board shows only the summary card; the tables follow the same layout as the other boards and are not drawn.
- Mockup-local classes start with `an-`. In the design system they are the `totals-` classes of `design/tokens/components.css`, with the reference page `design/components/totals-parts.html`; the web uses those. The phone rows (`.an-prow`, `.an-pl`, `.an-psum`) are the same `.totals-table` restyled by width, not a second markup.
- On the phone the compared sum is plain text, not a link: two links stacked that close would be easy to mis-tap. On wide screens both sums are links.
- Other classes used by the mockups but not defined in `design/`: `.chev` and `.mk` (the `.mk` page modifier only sets the grid of the filter column).
- The artifact's bundled stylesheet (`ds/walletstate/bundle.css`) is replaced by `../../styles.css`. The artifact's `support.js` and the DC runtime are dropped; each page contains only the artboard markup and its page-specific `<style>`.
- Static pages: links are placeholders (`href="#"`), and the interactions (period and comparison choice, the sheet, the folder toggles) are described in the spec, not shown.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1797115326-eae3` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
