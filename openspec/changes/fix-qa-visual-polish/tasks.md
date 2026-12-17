# Tasks

No contract and no server change: groups 2 and 3 are empty.

## 1. Design

- [x] 1.1 Tokens: tree inside a card padded by `var(--sp-2)`; the rows of a list that touch a card's edge (`.card.list > .row`, `.card > .list:first-child / :last-child > .row`) get the outer corners `calc(var(--r-lg) - 1px)` (the `.un-row` rule folded into it); `.icon-btn:disabled` dimmed, no pointer events, hover only `:not(:disabled)`; `.scroll-area { overflow-y: scroll }`; `.menu-value` (no transform); baseline for the `tfoot` of `.totals-table`; `.line-row` laid out as account line, subject line, then asset and amount
- [x] 1.2 Component reference pages: tree in a card (hover, selected on the first and last row), list card hover on the first and last row, disabled icon button beside an enabled one, the user menu with the version; `node tools/check-design-refs.mjs components patterns` passes
- [x] 1.3 Mockup `design/fix-qa-visual-polish/`: the lookup records table at 1440 px and 375 px, «Свій період» in the filter column (empty and filled) and in a sheet, «Розширена» at 1024 px with a long account, a subject and a twelve-character ISIN; README; `node tools/check-mockups.mjs` passes
- [x] 1.4 Owner approves the mockup; README status and `design/mockups.md` updated

## 4. Web

- [x] 4.1 Lookup page: the «вище» icon turned on a wrapper span (`ws-icon` is `display: contents`); unit test that the wrapper is a span, is not `display: contents` and is rotated, and that the second button has none
- [x] 4.2 Lookup page: the records table columns per the mockup (fixed layout, headers on one line)
- [x] 4.3 The default hint: label and hint spans joined by `&ngsp;`, no leading space in the source or the translation; unit test of the rendered «Типово · якщо нічого не підійшло»
- [x] 4.4 Imports page: separators as their own elements in source and mapper rows (the format word, «CSV» or «JSON», is its own span too), translations without «· », no local `.row-sep` style, the `margin-inline-start` rule removed; `messages.uk.json` updated
- [x] 4.5 `period-choice`: the date fields stack in the filter column per the mockup
- [x] 4.6 User menu: the desktop «Налаштування» item with its icon; the version in `.menu-value`; unit test for both
- [x] 4.7 Analytics: the total row uses the token rule (no local style needed beyond the class the token names)
- [x] 4.8 Entry dialog «Розширена»: markup matches the new `.line-row` layout (order of fields if the grid needs it)

## 5. E2E

- [x] 5.1 «Hovering the first row of a tree in a card» and «Hovering the first row of a day card»: the highlight's computed corner radius and inset keep it inside the card
- [x] 5.2 «A disabled icon button»: the first record (a «Містить» «сільпо») has «вище» disabled with opacity below 1 and an upward arrow (its wrapper is not `display: contents` and is rotated 180°)
- [x] 5.3 «A page grows a scroll bar» (`overflow-y: scroll`): the «Доходи» tab's x does not change when switching to a long «Витрати» (with classic scroll bars forced in the test)
- [x] 5.4 «The version in the user menu»: the version's computed `text-transform` is `none`
- [x] 5.5 «The records table reads at a glance»: the matcher select and the target are not truncated (`scrollWidth <= clientWidth`) at 1440 px
- [x] 5.6 «A custom period in the filter column» at 1800 px with «До» empty, and «in the filter sheet» at 1280 px: the date inputs show their whole date and placeholder (`scrollWidth <= clientWidth`)
- [x] 5.7 «Advanced tab reads its postings» (existing scenario, `wallets-entries`): the account, subject and asset selects are not truncated for a long account, a long subject and a twelve-character ISIN
- [x] 5.8 «A total row in analytics»: the label and the first amount share a baseline (zero-size inline-block probes at the start of each, bottoms within 1 px)
- [x] 5.10 Phone (375 px): the lookup records grid (target and actions take the row, nothing cut), «Свій період» in the phone sheet, and «Розширена» (account, subject and asset readable, one above the other)
- [x] 5.9 `npm run check` and `npm run e2e` in `web/` pass; `node tools/check-migrations.mjs` passes

## 6. Docs sync

- [x] 6.1 `design/mockups.md` names the new mockup for the lookup page, the filter panel and «Розширена»
- [ ] 6.2 Archive the change with `/openspec-archive-change`
