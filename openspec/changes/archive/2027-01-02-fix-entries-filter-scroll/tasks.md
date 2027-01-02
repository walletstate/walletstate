# Tasks

## 1. Design

- [x] 1.1 `design/fix-entries-filter-scroll/`: «Операції» at 2000 px with both areas scrolled, a low window, one entry beside a long column, «Аналітика» with its tabs, dark theme; `node tools/check-mockups.mjs`
- [x] 1.2 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Web

- [x] 2.1 E2E that fails first on the code of `main`: «A filter ticked far down the page»
- [x] 2.2 `.scroll-area`, `.check-row` and the label of `ws-checkbox` are positioned; 2.1 passes
- [x] 2.3 The column in `design/tokens/`: sticky, own scroll, sticky head, the margin at the end of the page, the tabs of analytics; reference page `design/components/filter-panel.html`
- [x] 2.4 The helper that goes to the start when the filter changes, on the four pages, with unit tests

## 3. E2E

- [x] 3.1 «The list scrolls, the column stays» and «The column scrolls, the list stays»
- [x] 3.2 «A filter changed from the middle of the list», «A short list beside a long column»
- [x] 3.3 «Tabs above the column» on both pages of analytics; the same column on market prices
- [x] 3.4 «A filter ticked in a sheet» at tablet and phone widths
- [x] 3.5 By the keyboard: Tab through a long column, the focused control is visible below the head

## 4. Checks and docs

- [x] 4.1 `web-coding-rules.md` §3a: the column scrolls on its own
- [x] 4.2 Look at the real app: tall and low windows, tablet, phone, both themes
- [x] 4.3 Review, full local checks
