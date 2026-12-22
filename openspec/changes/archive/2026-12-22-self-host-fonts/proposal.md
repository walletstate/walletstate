## Why

The UI font, Hanken Grotesk, comes from Google Fonts and has no Cyrillic there. Ukrainian text falls back to the system
font while the Latin letters and digits beside it are drawn in Hanken, so the look and the text widths differ per
device. Every clean load of a self-hosted finance app also sends requests to Google.

## What Changes

- The UI font is IBM Plex Sans, chosen by the owner on 2026-12-22 from IBM Plex Sans, Onest and Golos Text shown on the
  app's screens. It has the Ukrainian alphabet and ₴ in every weight used, and matches IBM Plex Mono in the amounts.
- The font files are in the repository (`design/fonts/`), and the app serves them itself with long caching.
- A clean load of the app makes no request to another host.
- The logo and the brand mark do not change.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `design-system`: the fonts and where their files are
- `web-foundation`: no requests to other hosts, caching of the font files

## Impact

- **Design:** `design/fonts/`, `design/tokens/fonts.css`, `design/tokens/typography.css`; the mockups get the new font
  through `design/styles.css`
- **Web:** every screen's text; `web/nginx/`; e2e
- **Notices:** the licence of the fonts in `THIRD_PARTY_NOTICES.md`
- No server, contract or migration change; no wallet data involved
