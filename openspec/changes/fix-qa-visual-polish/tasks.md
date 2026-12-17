# Tasks

No contract and no server change: groups 2 and 3 are empty.

## 1. Design

- [x] 1.1 Tokens: tree inside a card padded by `var(--sp-2)`; `.list > .row:first-child / :last-child` outer corners `calc(var(--r-lg) - 1px)` (the `.un-row` rule folded into it); `.icon-btn:disabled` dimmed, no pointer events, hover only `:not(:disabled)`; `.scroll-area { scrollbar-gutter: stable }`; `.menu-value` (no transform); baseline for the `tfoot` of `.totals-table`; `.line-row` laid out as account line, subject line, then asset and amount
- [x] 1.2 Component reference pages: tree in a card (hover, selected on the first and last row), list card hover on the first and last row, disabled icon button beside an enabled one, the user menu with the version; `node tools/check-design-refs.mjs components patterns` passes
- [x] 1.3 Mockup `design/fix-qa-visual-polish/`: the lookup records table at 1440 px and 375 px, «Свій період» in the filter column (empty and filled) and in a sheet, «Розширена» at 1024 px with a long account, a subject and a twelve-character ISIN; README; `node tools/check-mockups.mjs` passes
- [x] 1.4 Owner approves the mockup; README status and `design/mockups.md` updated

## 4. Web

- [x] 4.1 Lookup page: the «вище» icon rotated on its `svg`; unit test that the first move button's svg is rotated and the second's is not
- [x] 4.2 Lookup page: the records table columns per the mockup (fixed layout, headers on one line)
- [x] 4.3 `lookup.defaultHint` in `messages.uk.json` starts with a space; unit test of the rendered label in Ukrainian or an e2e check of the text
- [x] 4.4 Imports page: separators as their own elements in source and mapper rows, translations without the leading «· », the `margin-inline-start` rule removed; `messages.uk.json` updated
- [x] 4.5 `period-choice`: the date fields stack in the filter column per the mockup
- [x] 4.6 User menu: the desktop «Налаштування» item with its icon; the version in `.menu-value`; unit test for both
- [x] 4.7 Analytics: the total row uses the token rule (no local style needed beyond the class the token names)
- [x] 4.8 Entry dialog «Розширена»: markup matches the new `.line-row` layout (order of fields if the grid needs it)

## 5. E2E

- [x] 5.1 «Hovering the first row of a tree in a card» and «Hovering the first row of a day card»: the highlight's computed corner radius and inset keep it inside the card
- [x] 5.2 «A disabled icon button»: the first record's «вище» is disabled with opacity below 1
- [x] 5.3 «A page grows a scroll bar»: the «Доходи» tab's x does not change when switching to a long «Витрати» (with classic scroll bars forced in the test)
- [x] 5.4 «The version in the user menu»: the version's computed `text-transform` is `none`
- [x] 5.5 «The records table reads at a glance»: the matcher select and the target are not truncated (`scrollWidth <= clientWidth`) at 1440 px
- [x] 5.6 «A custom period in the filter column»: both date inputs are wide enough for the whole date (`scrollWidth <= clientWidth`) at 1440 px
- [x] 5.7 «Advanced tab reads its postings» (existing scenario, `wallets-entries`): the account, subject and asset selects are not truncated for a long account, a long subject and a twelve-character ISIN
- [x] 5.8 «A total row in analytics»: the label and the first amount share a baseline (the bottoms of their first line boxes within 1 px)
- [ ] 5.9 `npm run check` and `npm run e2e` in `web/` pass; `node tools/check-migrations.mjs` passes

## 6. Docs sync

- [x] 6.1 `design/mockups.md` names the new mockup for the lookup page, the filter panel and «Розширена»
- [ ] 6.2 Archive the change with `/openspec-archive-change`
