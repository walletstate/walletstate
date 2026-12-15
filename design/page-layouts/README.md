# Макети сторінок

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/7jfKPFH1VrTNs8BvfHDxJN> — «WalletState — макети сторінок» |
| Approved version | `1796489437-87bd`, approved by the owner on 2026-12-05 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-page-layouts` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/accounts.html` | Рахунки · 1440 · список у колонках: the account tree as tabular rows (name, tags, balances, value in UAH), the «+N» tag cell with its popover open, the list toolbar with the tag filter and «Показати архівні» at the start and «Нова папка» / «Новий рахунок» at the end |
| `mockup/accounts-1024.html` | Рахунки · 1024 · вузький список: below 880 px the rows wrap; tags and balances move to a second line |
| `mockup/entries.html` | Операції · 1440: the flat, date-grouped register in the same columns, the active-filter chip row under the toolbar (`Тег: owner=A` with its remove button), the «Показати ще» control |
| `mockup/profile.html` | Профіль · 1440 · форма: the profile and password forms in a column of 760 px, centred |
| `mockup/account.html` | Рахунок · 1440 · дві колонки: the account detail on a 1180 px page; the aside (balance, facts, actions) first in the DOM and in the right-hand column, the register (Проводки) in the left-hand main column |
| `mockup/account-1024-dark.html` | Рахунок · 1024 · одна колонка · темна: below the two-column threshold the detail collapses to one column, facts first, then the register |

## Decisions shown in the mockups

- Three page layouts: list up to 1440 px, detail up to 1180 px in two columns (two columns from a 788 px page container, that is 1100 px of window with the side bar open; the artifact's captions say 820 px, the build follows `design.md`), form up to 760 px centred.
- The account list is tabular once the list is at least 880 px: name | tags | balances | value in UAH, one row per account. Below that, rows wrap their tags and sums onto a second line.
- The tags cell shows what fits and then «+N». «+N» opens a popover with all the tags (the mockup shows it open on «Mono White (A)»).
- The list toolbar has its filters at the start and its actions at the end.
- Active filters appear as a chip row directly under the toolbar; each chip has a remove button.
- The detail page puts the aside first in the DOM, so on a narrow page the facts and balance come before the register.
- The register on the detail page starts directly under the top bar, not under the facts.

## Known gaps

- No phone artboard. The phone layout is unchanged; `design/real-data-fixes/` is its reference.
- The other list and detail pages follow these layouts; they are not drawn separately.
- `mockup/entries.html` shows the register with the active tag filter only; the filter controls themselves are the next change.
- `EntriesFilters.dc.html` is a sketch of the next change, `add-entry-filters`, not approved here, and is not part of this snapshot.
- The layout classes used here are mockup-local and do not exist yet in `design/tokens/` or `design/components/`: `.pl-list`, `.pl-detail`, `.pl-form`, `.dl`, `.dl-aside`, `.dl-main`, `.tt`, `.tc-*`, `.tag-more`, `.tag-pop`, `.tb-filters`, `.tb-actions`, `.af-row`, `.filter-chip`, `.folder`, `.fsel`, `.reg-row`. They become `.page-list`, `.page-detail`, `.page-form`, `.detail-aside`, `.detail-main`, `.toolbar-filters`, `.toolbar-actions`, `ws-active-filters` and the other names in `openspec/changes/add-page-layouts/design.md`.
- The artifact's uploaded stylesheet (the bundled design-system CSS) and its `project/ds/walletstate/tokens.json` are replaced by `../../styles.css`. The artifact's Google Fonts link is not copied; fonts come from `design/tokens/fonts.css`.
- The artifact's `data-props` tweaks are fixed per artboard: `account-1024-dark.html` is the dark one, the rest are light.
- The artifact's runtime (`support.js`, the DC script) is dropped; each page contains only the artboard markup and its page-specific `<style>`.
- Static screens: links are placeholders (`href="#"`); hover popovers, focus and keyboard behaviour are not shown. Behaviour is in the spec.
- Sample data differs between artboards: amounts, dates and tags are illustrative and do not add up across screens.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1796489437-87bd` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
