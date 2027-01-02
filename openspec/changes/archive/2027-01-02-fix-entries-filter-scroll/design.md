# Design

## Context

`.app` fills the window and `.scroll-area` (`<main>`) scrolls every page. Four pages show a panel as a column: `.has-filter-column` is a grid of `.filter-panel` and `.list-area`, by a container query of
`.page` from 1176 px.

**Cause of the empty window.** The native checkboxes of the filter are `.visually-hidden`: `position: absolute`, and nothing between them and the document is positioned. They are laid out against the
document, so the `overflow` of `.scroll-area` and `.app` does not clip them, and a long tree makes the document taller than the window. A click focuses the hidden input, and the browser scrolls the
document to it. Reproduced in Chromium 159 on a static page with the styles of `main` at 2000 × 1275: 120 rows make the document 3753 px high, and a click moves the application up by 955 px.

The same hidden inputs and labels are used elsewhere, so any long page can have it.

## Goals / Non-Goals

**Goals:** fix the cause in the shared styles, one behaviour of the column on all four pages.

**Non-Goals:** the sheets, the account page, restoring the scroll position after navigation.

## Decisions

**1. `.scroll-area` is positioned.** Whatever a page positions absolutely then belongs to the scroller and is clipped by it. This covers every page of both shells. Hiding the overflow of the document instead would only
hide the scroll bar: the browser still scrolls such a document to a focused element.

**2. `.check-row` and the label of `ws-checkbox` are positioned too.** The hidden input stays at its own row, inside whichever region scrolls: the column, a sheet, a dialog, the editor of a card. Without it, the new
scroller of the column would repeat the bug one level lower.

**3. The column is sticky and scrolls inside; the list keeps the scroll of the page.** `.filter-panel` in `.has-filter-column` gets `position: sticky`, a `max-height` and `overflow-y: auto`. The member sees two
independent areas, and the list keeps its scroll bar at the edge of the window, the wheel works over the margins, and nothing changes in the markup of four pages. Alternative: two panes of a fixed height. Each page would need
a chain of heights, the toolbar and the tabs would take room from the list for good, and the list's bar would stand in the middle of the window.

**4. The height comes from the scroller** (`container-type: size` on `.scroll-area`, `cqh`), since the top bar has no fixed height. The column leaves the page's margin above and below; such a page has the same margin
at its end, otherwise the column would be pushed up at the end of the list. On a page with tabs above the column their height is subtracted too, so the lower edge is never cut.

**5. The head of the panel is sticky inside it**, with `scroll-padding` so a focused control does not stop under it. `overscroll-behavior: contain` keeps the wheel in the column,
but in Chromium it also stops the wheel over a column with nothing to scroll; so the directive `wsOwnScroll` marks the column only while it overflows, and the style applies then.

The scroll bar of the column is quiet, as the owner asked at the mockup: 3 px against the border, in the colour of the border, clearer while the pointer is over the column, from under the head to the rounded corner.

**6. What stays above the list.** The top bar with the page's title stays, as now. The toolbar, chips and totals scroll with the list: after a change the page is at its start, so they are in view when they matter.

**7. To the start after a change.** A small helper in `core/page` sets the scroller to 0 when the filter changes while the column is shown. Today it happens only when the list gets short while it loads. Row tags, chips
and «Скинути» change the filter too and act the same. «Показати ще» is a button and does not change the filter, so it keeps the position.

**8. Nothing else depends on the scroller.** Headings of days are not sticky, the list loads more by a button, the tag picker of the panel opens inside its section, dialogs are overlays of the document.

## Risks / Trade-offs

- A new size container could answer unnamed container queries or `cqh` of pages → all such queries in `design/` have a nearer or a named container; the full e2e run covers the pages.
- In a very low window the column is short → it still scrolls, and its head takes about 60 px.
- Opening an entry and going back shows the start of the list, as now → left out; a change of its own if wanted.
