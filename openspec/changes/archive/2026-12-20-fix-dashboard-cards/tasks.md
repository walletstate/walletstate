# Tasks

No contract and no server change.

## 1. Design

- [x] 1.1 `.field .search-box` keeps its height; `node tools/check-design-refs.mjs components patterns` and `node tools/check-mockups.mjs` pass

## 2. Web

- [x] 2.1 «Баланси» names a nested folder by its path; unit test «Folders of the same name»
- [x] 2.2 The name dialog focuses its field (jsdom has no layout to focus by, so the e2e covers it)

## 3. E2E

- [x] 3.1 «Naming from the keyboard», «Search above the tree» and «Folders of the same name»
- [x] 3.2 `npm run check` and `npm run e2e` in `web/` pass; `node tools/check-migrations.mjs` passes

## 4. Docs sync

- [x] 4.1 Archive the change
