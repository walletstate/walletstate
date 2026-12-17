## Context

A QA pass (2026-12-17) listed thirteen visual and text defects in the web app. Most break a rule
the design system or a spec already states; three need a small layout decision (the lookup records
table, «Свій період», the advanced postings). Every fix lands in `design/` first and the web app
follows, as `design/README.md` asks. No server, contract or data change.

## Goals / Non-Goals

**Goals:** fix the thirteen defects at their source (the token or component rule, not a local
override per screen), with tests where the defect can come back unnoticed.

**Non-Goals:** posting order and amount scale (`fix-entry-shape-and-amount-scale`); folder sums
(the owner decided to keep full precision, as `wallets-prices` says); the QA observations.

## Decisions

### Design system (`design/tokens/`)

- **Tree highlight inside a card.** A tree placed directly in a card gets an inner padding of
  `var(--sp-2)` (8 px), as the approved `design/page-layouts/mockup/accounts.html` already draws it,
  so every row's highlight keeps its `--r-sm` corners with an even gap to the card's edge. Rounding only the first and last row was rejected: the last visible row of a
  tree can sit deep in an expanded folder, and the selected and drop-target states need the same
  shape on every row.
- **List row hover inside a card.** The rule `.un-row` already has becomes the general one: a first or last
  `.row` that touches the card's edge gets the card's inner radius (`calc(var(--r-lg) - 1px)`) on
  its outer corners. `overflow: clip` on the card was rejected: menus and tooltips anchored in
  rows would be cut.
  The selectors are `.card.list > .row` and `.card > .list:first-child / :last-child > .row`; a list under a card
  head or above a «more» link keeps square corners.
- **Disabled icon button.** `.icon-btn:disabled { opacity: .5; pointer-events: none; }`, the same
  as `.btn:disabled`; the hover rule is limited to `:not(:disabled)` so the state is right even
  where pointer events come through (keyboard focus, tests).
- **Stable gutter.** `.scroll-area` gets `overflow-y: scroll`, so its track is there whether or not the page
  scrolls. `scrollbar-gutter: stable` was tried first and rejected: headless Chromium (the e2e browser) reserves
  about 11 px for it although its scroll bars are hidden, which broke the centring of list pages and pushed the
  detail page's container under its 788 px two-column breakpoint at 1100 px. Overlay scroll bars (macOS default,
  phones) take no room either way.
- **Values inside uppercase labels.** A `.menu-value` class (no transform, no extra tracking,
  mono) for the value part of a label line; the user menu wraps the version in it.
- **Total rows.** The analytics totals are a `.totals-table`; its `tfoot` cells align to the
  baseline (a flex column of amounts takes its first line's baseline), as `.totals-summary` already
  does; the other rows keep `top`.

### Web

- **Move-up arrow.** `ws-icon` renders with `display: contents`, so a transform on the host does
  nothing. The page rotates the inner `svg` (`.icon-up svg { transform: rotate(180deg) }`) rather
  than adding a second caret icon to the set.
- **Lookup records table.** The page stays a form page (≤ 760 px). The table gets
  `table-layout: fixed` with column widths: matcher wide enough for «Діапазон» plus the select's
  chevron, value fixed, actions sized to three icon buttons, target the rest; headers
  `white-space: nowrap`. The mockup checks that «Продукти, супермаркети» fits.
- **Lookup default hint.** `lookup.defaultHint` in `messages.uk.json` gets the leading space of
  the source text.
- **Import rows.** The «·» separators move out of the translated strings into the template as a
  separator element (the pattern of other list rows, `row-sub` with its gap), so both sides get the
  flex gap; the extra `margin-inline-start` goes.
- **«Свій період».** In the filter column the two date fields stack, «Від» above «До», each at the
  full width of the column; in a wider sheet they may sit side by side when both fit (each needs 9.5rem: a whole
  date and the calendar button measure 147 px). The mockup
  shows both.
- **User menu.** The desktop «Налаштування» item gets the same icon as on the phone menu.
- **«Розширена».** The posting block is laid out in the tokens (`.line-row`) the same on every width: the
  account takes the first line (with remove at its end), the subject the whole second line, then the asset
  (10.5rem, room for a 12-character ISIN) and the amount. Two lines (subject, asset and amount sharing the
  second) were drawn first; in the 600 px dialog they cut ISINs and subjects over ~15 characters, so the
  owner chose three lines.

## Risks / Trade-offs

- `overflow-y: scroll` shows an empty (disabled) track on short pages where the scroll bar is
  classic; it is the track pages already have when they scroll.
- Moving the import separators out of the translations changes four translation units; the
  Ukrainian file is updated in the same commit (`npm run check` catches a missing unit).

## Migration Plan

None: design and web only.

## Open Questions

None.
