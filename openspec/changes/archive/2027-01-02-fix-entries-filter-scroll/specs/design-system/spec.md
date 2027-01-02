# Spec Delta

## ADDED Requirements

### Requirement: The application stays in the window
Inside the application only the content area, and regions within it, SHALL scroll. The document SHALL NOT scroll, whatever the length of the page, and moving the focus to a control SHALL scroll only the
region that holds it.

#### Scenario: A filter ticked far down the page
- **GIVEN** a wallet with a tree of accounts and a list of entries, each several windows long
- **WHEN** a member scrolls «Операції» down and ticks an account in the filter column
- **THEN** the side bar, the top bar and the page fill the window as before, and there is one scroll bar at its edge

#### Scenario: A filter ticked in a sheet
- **WHEN** a member opens «Фільтри» as a sheet over a long list, scrolls the sheet to the end of a long tree and ticks an account
- **THEN** the sheet and the application stay where they were

### Requirement: Filter column scrolls on its own
The column and the list SHALL scroll independently. The column is at most as high as the content area
without the page's margins, and keeps its place while the list scrolls; on a page with tabs above it, it first moves up by
the height of the tabs. When its sections do not fit they scroll inside it, under its head («Фільтри»,
«Скинути»), and the wheel at either end of the column does not scroll the list; over a column that fits whole the wheel scrolls the list. Long names wrap, and the column never scrolls sideways. Everything in the column can be
reached with the keyboard, and the focused control is not hidden under the head. When a filter changes in the
column, the page goes to its start and the column keeps its position. The mockup is `design/fix-entries-filter-scroll/`.

#### Scenario: The list scrolls, the column stays
- **WHEN** a member scrolls a long list of «Операції» to its end at 2000 px
- **THEN** the filter column is where it was, whole within the window

#### Scenario: The column scrolls, the list stays
- **WHEN** a member turns the wheel over a column with a long tree until its end and further
- **THEN** the last section is shown, «Фільтри» is still at the top of the column, and the list has not moved

#### Scenario: A column that fits
- **WHEN** the sections are folded so the column fits the window, and a member turns the wheel over it
- **THEN** the list scrolls

#### Scenario: A filter changed from the middle of the list
- **WHEN** a member who scrolled both the list and the column ticks an account
- **THEN** the page shows the start of the filtered list with its chips, and the column shows the ticked account at the same place

#### Scenario: A short list beside a long column
- **WHEN** a filter leaves one entry, and the tree of accounts is longer than the window
- **THEN** the page itself does not scroll, and the end of the column is reached by scrolling the column

#### Scenario: Tabs above the column
- **WHEN** a member opens «Аналітика» at 2000 px with a long tree open in the column
- **THEN** the lower edge of the column is within the window before and after the page is scrolled

## MODIFIED Requirements

### Requirement: Filter column and filter sheets
A list page with many filters SHALL show its filter panel as a column of 272 px at the start of the
page, within the list page's 1440 px, while the page is at least 1176 px wide, so the list beside
it keeps at least 880 px and its tabular rows. Its sections fold, and the toolbar, the active-filter
row and the list take the rest of the width.
How it scrolls is in «Filter column scrolls on its own».

Below that width, and on detail pages, the panel opens from «Фільтри» (with a badge counting the active
values):
- from 768 px of window: a side sheet from the start edge, 360 px wide, over a scrim;
- on the phone: a bottom sheet up to 90 % of the screen height, its sections scrolling, with
  «Готово» fixed at the bottom.

Both sheets close with «Готово», Esc or a tap on the scrim, keep focus inside while open and
return it to «Фільтри». The sections (search field, period choices, checkbox trees, tag picker,
amount range) are components of the design system with reference pages, so the analytics screen
and dashboard card settings reuse them. The mockup snapshot is `design/entry-filters/`.

#### Scenario: Column on a wide screen
- **WHEN** a member opens «Операції» at 2000 px
- **THEN** the filter column is 272 px at the start of the page, and the list beside it has tabular rows

#### Scenario: Side sheet on a laptop
- **WHEN** a member opens «Операції» at 1280 px with the side bar open and presses «Фільтри»
- **THEN** the panel opens as a side sheet, and Esc closes it and returns focus to «Фільтри»
