# Tasks

No server, contract or migration change.

## 1. Design

- [x] 1.1 The owner chooses the font on the app's screens
- [x] 1.2 Font files in `design/fonts/`, `@font-face` rules, `--font-ui`; the Design System Artifact generator
- [x] 1.3 Reference pages, shell and mockups open with the new font from a clone

## 2. Web

- [x] 2.1 nginx: caching of the font files, 404 for a missing one
- [x] 2.2 Main screens at 1440, 900 and 390 px in both themes: no cut or overlapping text; fixed widths chosen because of the system font

## 3. E2E

- [x] 3.1 A clean load makes no request to another host
- [x] 3.2 Ukrainian text is drawn in the app's fonts, and the font files are cached

## 4. Docs sync

- [x] 4.1 `THIRD_PARTY_NOTICES.md`, `design/README.md`, `monorepo-structure.md`
- [x] 4.2 Archive the change
