## Why

A QA pass over the web app (2026-12-17) found thirteen small visual and text defects. None loses
data, but together they make the app look unfinished: highlights that poke over a card's rounded
corners, a «move up» button that shows a down arrow, disabled buttons that look enabled, values
cut off in the lookup table, the entry dialog's advanced pickers and the custom period, uneven
separators, a missing icon and space, a jumping layout and a commit hash shown in capitals.

## What Changes

Design system (`design/tokens/`, reflected in `design/components/`):
- **Highlights follow the card.** The hover, selected and drop-target highlight of a tree row and
  the hover of a clickable list row stay inside the rounded corners of the card that holds them
  (today the tree's 9 px corners and the list's square ones cover the card's 18 px curve).
- **Disabled icon buttons** look disabled (as `.btn:disabled`) and get no hover.
- **Stable scroll gutter.** The content area keeps the room of its scroll bar, so pages do not
  shift sideways when they get one.
- **Uppercase labels keep values.** A value shown inside an uppercase label (the version in the
  user menu) keeps its own case.
- **Report totals share a baseline.** The «Разом» label and the amounts of a total row in a
  report table sit on one baseline.

Web:
- The lookup records table: the «вище» button shows an upward arrow; the columns are sized so the
  matcher («Діапазон») and the target are readable within the form page width, and the headers do
  not wrap.
- The lookup default's hint reads «Типово · якщо нічого не підійшло» (Ukrainian translation).
- Import source and mapper rows space «·» evenly, as other rows do.
- «Свій період» shows whole dates in its two fields in the filter column.
- The desktop user menu shows the icon of «Налаштування», as the other items and the phone menu do.
- «Розширена» in the entry dialog lays each posting out on three lines (account and remove; subject;
  asset and amount) on every width, so the account, the subject and a 12-character ticker read in full.

Not in this change: posting order and amount scale in the entry dialog (`fix-entry-shape-and-amount-scale`);
folder totals (kept at full precision per `wallets-prices`).

**UI (design + web):** existing screens only. A mockup for the three layout changes (the lookup
records table, «Свій період», «Розширена»); the rest restores what the design system and specs already describe.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `design-system`: highlights inside rounded cards, disabled icon buttons, scroll bar track that is always there,
  values inside uppercase labels, total rows on one baseline
- `imports-mappers`: the lookup records table is readable at the form page width
- `wallets-ledger-filter`: «Свій період» shows whole dates
- `wallets-entries`: the «Розширена» posting block on three lines

## Impact

- **Module:** web and `design/` only; no server code, no contract, no migration
- **Isolation:** unchanged (no data access changes)
- **Design:** `design/tokens/components.css`, `design/tokens/app-shell.css`, the component reference
  pages; a mockup folder `design/fix-qa-visual-polish/`
- **Web:** `features/imports` (lookup page, imports page), `ui/ledger-filter/period-choice`,
  `shell/user-menu`, the entry dialog's advanced tab, `locale/messages.uk.json`
