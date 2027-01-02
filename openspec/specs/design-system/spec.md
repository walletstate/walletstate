# design-system Specification

## Purpose

The visual language and UI patterns every WalletState screen reuses: theme-aware design
tokens kept in `design/` as the single source, accessible contrast and focus, the core
component set, amount display, the application shell, shared UI patterns, Ukrainian copy
conventions, and the per-feature mockups made and approved in `design/<feature>/`.

## Requirements

### Requirement: Design tokens are the single source
The visual language SHALL be defined once, as CSS custom properties in `design/tokens/`:
semantic colours for a light and a dark theme, typography (UI and figures fonts, sizes,
tracking), spacing, radii, shadows and the focus ring. The web app SHALL import these
files directly, and product code SHALL use only semantic tokens, never raw colour values.

#### Scenario: A token change reaches the app without copying
- **WHEN** a designer changes the value of a semantic colour token in `design/tokens/`
- **THEN** the web app picks up the new value from the same file, with no second copy to update

#### Scenario: Themes share token names
- **WHEN** the theme switches between light and dark
- **THEN** every semantic token has a value in both themes, under the same name

### Requirement: Accessible contrast and focus
Text and icon colour tokens SHALL meet WCAG 2.2 AA contrast against the surfaces they are
used on, in both themes, and every interactive component SHALL show a visible focus ring
when reached by keyboard.

#### Scenario: Contrast is checked for both themes
- **WHEN** the token contrast check runs
- **THEN** every text/surface pair the components use reaches at least 4.5:1 (3:1 for large text and icons) in light and in dark theme, or the check fails naming the pair

#### Scenario: Keyboard focus is visible
- **WHEN** a user tabs to a button, input, link or menu item in a component reference
- **THEN** the element shows the focus ring defined by the tokens

### Requirement: Core component set
The design system SHALL define the core components every feature reuses — button,
icon button, input, select, checkbox and switch, chip and pill, tag, card, list row,
tree, tabs and segmented control, dialog, menu, toast, empty / loading / error state,
amount display, tag input, icon picker — each with its variants, states (default, hover,
focus, disabled, error where relevant) and a short usage note, as an HTML reference in
`design/components/` built only from the tokens.

#### Scenario: A component reference shows all states
- **WHEN** someone opens a component's reference page
- **THEN** it shows every variant and state of the component, rendered with the tokens in light and dark theme, with its usage note

#### Scenario: Features build from the set
- **WHEN** a feature mockup needs a control the set does not have
- **THEN** the component is added to the design system first, and the mockup uses it from there

### Requirement: Amount display
Money and quantities SHALL be shown in one consistent way: in the Ukrainian number format
(space as thousands separator, comma as decimal separator), rounded to the asset's display
scale, followed by the asset's symbol or, without one, its ticker; in tabular monospace figures;
negative amounts with a true minus sign and the negative colour, incoming amounts with the
positive colour where direction matters. A fiat amount always shows exactly its scale (2 for
the hryvnia, the dollar and the euro); any other asset drops trailing zeros of the fraction,
and the comma with them when nothing is left. The full stored precision SHALL remain available
on demand, also without trailing zeros. A value computed by the app rather than stored (a value
in the reporting currency, a folder sum, the net worth) is shown at the asset's scale only,
with nothing on demand. An amount per unit (a distribution or a coupon per unit) is a rate: it
shows every stored digit, never fewer than a fiat asset's scale, with nothing hidden.

#### Scenario: A fiat amount
- **WHEN** an amount of −1234.5 in an asset with symbol "₴" and scale 2 is shown
- **THEN** it reads "−1 234,50 ₴" in the negative colour

#### Scenario: A crypto amount without symbol
- **WHEN** an amount of 0.00566289 in an asset with ticker "BTC", no symbol and scale 8 is shown
- **THEN** it reads "0,00566289 BTC"

#### Scenario: Full precision on demand
- **WHEN** a user hovers or focuses an amount whose stored value has more digits than the display scale
- **THEN** the full stored value is shown

#### Scenario: Trailing zeros of a non-fiat amount are dropped
- **WHEN** amounts of 1.306285140000000000 ETH (scale 18), 7.382500 USDT (scale 6), 0.000000000 SOL (scale 9) and 50 of a bond with scale 0 are shown
- **THEN** they read "1,30628514 ETH", "7,3825 USDT", "0 SOL" and "50 UA4000238968"

#### Scenario: A rate per unit shows every digit
- **WHEN** amounts per unit of 0.0835 UAH, 1.1 UAH and 0.24375 USD are shown
- **THEN** they read "0,0835 ₴", "1,10 ₴" and "0,24375 $"

#### Scenario: A computed value has no hidden digits
- **WHEN** the net worth computed from prices is 597627.39500722135829348420 UAH
- **THEN** it reads "597 627,40 ₴" and offers no longer value on hover or focus

### Requirement: Application shell
The design system SHALL define the application shell: navigation to Home, Entries,
Accounts, Categories, Subjects, Assets, Analytics, Imports and Settings, with the first four on
the phone's bottom bar and the rest in the user menu; the current wallet with a switcher; a global "new entry"
action; the user menu with profile, theme and logout; and narrow-screen behaviour where
navigation collapses without losing any destination. The approved mockup is the snapshot
in `design/shell/mockup/` (see `design/shell/README.md`).

#### Scenario: Switching wallets from anywhere
- **WHEN** a user opens the wallet switcher on any screen
- **THEN** they see their wallets with the current one marked and an action to create or join a wallet

#### Scenario: Narrow screen keeps every destination
- **WHEN** the viewport is narrower than the tablet breakpoint
- **THEN** navigation collapses into a compact form that still reaches every destination and the "new entry" action

#### Scenario: Theme follows the system until chosen
- **WHEN** a user has not chosen a theme
- **THEN** the shell follows the operating system's light/dark preference, and a choice in the user menu overrides it

### Requirement: Shared UI patterns
The design system SHALL define, with examples, the patterns every feature reuses: list →
detail navigation; forms with inline validation and a single primary action;
confirmation for destructive actions (typing the object's name for irreversible ones);
empty, loading and error states; paginated lists with "load more"; and errors shown by
their API `error` code with Ukrainian text, falling back to a generic message for unknown
codes.

#### Scenario: Irreversible action needs typed confirmation
- **WHEN** a user starts an irreversible action such as deleting a wallet
- **THEN** the confirmation dialog names the consequence and enables the action only after the user types the object's name

#### Scenario: A known API error is shown in Ukrainian
- **WHEN** an operation fails with an API error whose `error` code has a Ukrainian message
- **THEN** that message is shown next to the failed control or as a toast, per the pattern for that kind of error

#### Scenario: An unknown API error
- **WHEN** an operation fails with an `error` code that has no message yet
- **THEN** a generic Ukrainian message is shown and the request id is available for reporting

#### Scenario: An empty list explains the next step
- **WHEN** a list has no items
- **THEN** the empty state says what the list is for and offers the action that creates the first item

### Requirement: Ukrainian copy conventions
UI copy SHALL be Ukrainian, in sentence case, using one glossary of domain terms (гаманець,
рахунок, операція, рух, актив, об'єкт обліку, нерозібране …) kept in `design/`, with buttons
of at most about three words naming the action.

#### Scenario: Terms come from the glossary
- **WHEN** a mockup or component names a domain concept
- **THEN** it uses the glossary term, and a new concept is added to the glossary first

### Requirement: Old prototype is retired
The React prototype of the old record/category model and the React component sources
SHALL be removed from `design/`, keeping the tokens; the README SHALL describe the token,
component and mockup workflow.

#### Scenario: Design folder reflects the current model only
- **WHEN** someone opens `design/`
- **THEN** it contains tokens, component references, the shell, patterns, the glossary and feature snapshots — no screens of the old model

### Requirement: Tree rows fit their content
A tree row SHALL keep its name readable and never be wider than the tree. This rule applies to lists
narrower than 880 px and to pages other than a list page; wider lists on a list page follow
«Tabular list rows». The name takes the space it needs first and is cut with an ellipsis only when it alone is
wider than the row. What follows the name (type pills, tickers, tags, balances and the value in the
reporting currency) moves to a second line of the row when it does not fit beside the name, and
wraps there between whole items (a pill, a tag, one amount); no amount is ever cut. The row's «⋯»
stays at the end of the row. A leaf that leads to a page (an account, a subject, a wallet asset)
opens it when its row is clicked or activated with Enter, not only from its name; a folder row
still expands and collapses.

#### Scenario: A row with several balances on a phone
- **GIVEN** an account «[A] Mono накопичення» with the pills «bank», «monobank» and 50 of each of three bonds
- **WHEN** a member opens «Рахунки» at 375 px
- **THEN** the row shows the whole name on its first line, the pills and the three balances below it, and the page has no horizontal scroll

#### Scenario: Crowded rows on a wide screen
- **WHEN** a member opens «Рахунки» or «Категорії» at 1024 px with accounts holding four crypto assets
- **THEN** every account name is readable and the page has no horizontal scroll

#### Scenario: Row click opens the page
- **WHEN** a member clicks the row of an account, a subject or a wallet asset outside its name
- **THEN** its page opens

### Requirement: Controls in tight space
A select whose chosen option is wider than the control SHALL cut it with an ellipsis, never in
the middle of a letter. A select placed in a list row beside a title and a description SHALL
keep its own width and leave the text its space; on the phone layout it moves under the text at
the full width of the row.

#### Scenario: A long account in a narrow select
- **WHEN** «[B] MonoBank › [B] Mono Black» is chosen in a select narrower than the text
- **THEN** the select shows the beginning of it followed by «…»

#### Scenario: Reporting currency card
- **WHEN** a member opens «Налаштування» at 1024 px and at 375 px
- **THEN** «Валюта звітності» and its description read on full lines, and the select does not cover them

### Requirement: Page layouts by type
Every page SHALL use exactly one of three layouts, chosen by what the page is. Its width does not
depend on the feature that added it. The mockup snapshot is `design/page-layouts/`.

- **List**: a page whose main content is a list or tree of items («Рахунки», «Категорії»,
  «Об'єкти», «Активи», «Операції», administration «Користувачі», «Глобальні активи», «Іконки»).
  It fills the content area beside the side bar up to 1440 px and is centred beyond that. Its
  toolbar spans the same width as the list.
- **Detail**: the page of one item (an account, a subject, a wallet asset, a global asset, an
  entry). It is up to 1180 px wide. From 1100 px it has two columns: the main column (about two
  thirds) holds what grows with time (the register, postings, movements, history), and the side
  column (about one third) holds the item's facts and actions (balance, type, folder, identifiers,
  terms, price, edit and archive). Below 1100 px the side column comes first, above the main one,
  in a single column.
- **Form**: a page that is mainly one form or a few settings («Профіль», «Налаштування»). It is up
  to 760 px wide.

Dialogs keep their own widths. The phone layout below 768 px is a single column for every page
type.

#### Scenario: A list page on a wide screen
- **WHEN** a member opens «Рахунки» or «Операції» with the window 2000 px wide
- **THEN** the list is 1440 px wide and centred in the content area, and its toolbar is as wide as the list

#### Scenario: A list page on a laptop
- **WHEN** a member opens «Активи» at 1280 px
- **THEN** the list fills the content area beside the side bar, apart from the page padding

#### Scenario: A detail page on a wide screen
- **WHEN** a member opens the page of an account at 1440 px
- **THEN** the register is in the main column, and the balance and the account's facts and actions are in the side column beside it

#### Scenario: A detail page below 1100 px
- **WHEN** a member opens the page of a subject at 1024 px
- **THEN** the page is one column: the facts and actions first, then the movements

#### Scenario: A form page
- **WHEN** a user opens «Профіль» at 1440 px
- **THEN** the form is at most 760 px wide

### Requirement: List page toolbar
A list page's toolbar SHALL span the width of its list and have two zones:
- filters at the start: the tag filter, or «Фільтри» on a page with a filter panel that is not
  shown as a column;
- the page's actions at the end («Нова папка», «Новий рахунок»).

When the zones do not fit on one line, the filters wrap to further lines and the actions stay
together at the end. While at least one filter is active, a row of active filters SHALL show under
the toolbar. Each active filter is a chip naming the filter and its value, with a button that
removes it. From two active filters the row also has «Скинути все», which removes them all.

#### Scenario: An active tag filter
- **WHEN** a member filters «Операції» by the tag «owner=A»
- **THEN** a chip «Тег: owner=A» shows under the toolbar, and removing it shows all entries again

#### Scenario: Actions stay together
- **WHEN** a member opens «Рахунки» at 1024 px
- **THEN** «Нова папка» and «Новий рахунок» are side by side at the end of the toolbar

### Requirement: Tabular list rows
On a list page whose list is at least 880 px wide (from about 1200 px of window with the side bar
open, less with it collapsed), the rows of a list or tree SHALL lay out what follows the name
in columns shared by every row of that list, instead of wrapping to a second line:

- name (with the type pills and ticker that belong to it),
- tags,
- balances,
- value in the reporting currency, where the list shows one.

All amounts of a column are right-aligned with tabular figures, so equal places line up row to row.
A folder's sum sits in the value column of its rows. A row with several balances shows them in its
balances column, separated by «·». When they do not fit there, they wrap inside the column between
whole amounts, never under the name. An amount is never cut. The name is cut with an ellipsis only
when it alone is wider than its column, and its full text stays available on hover and to assistive
technology. Flat lists («Операції», «Користувачі», «Глобальні активи») use the same columns for the
fields they show. In a narrower list, and on every page that is not a list, rows follow «Tree rows fit
their content».

#### Scenario: Accounts with different balances line up
- **GIVEN** the accounts «Mono Black (A)» with −6 218,35 ₴ and «Mono USD (B)» with 1 240,75 $ ≈ 52 111,50 ₴
- **WHEN** a member opens «Рахунки» at 1440 px
- **THEN** both rows are one line, «≈ 52 111,50 ₴» and «−6 218,35 ₴» are right-aligned in the same column, and «1 240,75 $» is in the balances column

#### Scenario: An account with three bonds
- **GIVEN** the account «Моно накопичення (A)» holding 50 of each of three bonds
- **WHEN** a member opens «Рахунки» at 1440 px
- **THEN** the three balances are in the balances column of that row, the name stays on its own line, and its value in ₴ is in the value column

#### Scenario: Rows wrap again in a narrow list
- **WHEN** a member opens «Рахунки» at 1024 px with the side bar open
- **THEN** the rows follow «Tree rows fit their content», and the page has no horizontal scroll

### Requirement: Tags column in list rows
Where list rows are tabular (see «Tabular list rows»), a row's tags SHALL sit in the tags column. The row shows as
many whole tags as fit there, then a «+N» chip for the rest. Hovering or focusing «+N» shows every
tag of the row, and the chip is reachable with the keyboard and names the hidden tags to assistive
technology. A tag is never cut mid-text. The page of the item shows all its tags, and the tag filter
matches hidden tags the same as shown ones.

#### Scenario: Service tags do not push the balance away
- **GIVEN** the account «Mono Black (A)» with the tags «bank=monobank», «mono-account=sample-account-0001bl» and «owner=A»
- **WHEN** a member opens «Рахунки» at 1440 px
- **THEN** the row is one line, shows the tags that fit and «+N» for the rest, and its balance is in the value column

#### Scenario: Seeing hidden tags
- **WHEN** a member hovers «+2» on that row, or moves the keyboard focus to it
- **THEN** all the row's tags are shown

#### Scenario: Filtering by a hidden tag
- **WHEN** a member filters «Рахунки» by «owner=A», and that tag is hidden behind «+N» on some rows
- **THEN** those rows are in the result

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

### Requirement: Brand mark
The design system SHALL keep the WalletState mark and app icon as SVG in `design/brand/`,
with a one-colour version, an app icon whose mark stays inside the safe circle of a masked
icon (80 % of the width), and a tab icon drawn for 16 px. Wherever the product name is shown
as a brand (the side bar, the sign-in pages), the mark SHALL stand before it and take its
colours from the tokens of the current theme.

#### Scenario: Brand in both themes
- **WHEN** the side bar or a sign-in page is shown in the light or the dark theme
- **THEN** the mark stands on the accent tile in the theme's accent text colour

#### Scenario: Collapsed side bar
- **WHEN** the side bar is collapsed or is an icon rail
- **THEN** the mark is shown without the name

#### Scenario: Masked app icon
- **WHEN** a phone crops the app icon to a circle
- **THEN** the whole mark stays visible

### Requirement: Design System Artifact is an optional mirror
A Design System Artifact in Claude MAY present the repo's tokens, components, guidelines and glossary. It
SHALL be generated from the repo, and when the two differ the repo is right. No change SHALL need access
to it or wait for its update.

#### Scenario: A token change without the Artifact
- **WHEN** a contributor without access to the Artifact changes a token or component in `design/`
- **THEN** the change is complete with the repo's files and checks alone

#### Scenario: The mirror is updated
- **WHEN** the Artifact's owner publishes the files generated by `tools/design/gen_ds.py`
- **THEN** the Artifact shows the tokens and components of the commit they were generated from

### Requirement: Feature mockups are made and approved in the repository
Each feature with UI SHALL get its screens and states designed before web work starts, as static pages in
`design/<feature>/mockup/` that open from a clone without any account. Web work SHALL start only after the
owner approves the mockup. The feature's specs SHALL reference it; the spec wins over the mockup. Another
tool, such as a Claude artifact, MAY be used to draw, but the pages in the repo are what is approved.
`design/mockups.md` SHALL name the current mockup of each screen.

#### Scenario: The owner approves
- **WHEN** the owner approves the mockup, in the session or in the review of a draft pull request
- **THEN** the README names the owner's approval and its date, and web work may start

#### Scenario: Mockup drawn in another tool
- **WHEN** the screens were drawn as a Claude artifact
- **THEN** they are saved as pages in `design/<feature>/mockup/` and need nothing from the artifact to open

#### Scenario: Mockup changes after approval
- **WHEN** an approved mockup has to change
- **THEN** the web keeps following the approved pages until the owner approves the new ones

#### Scenario: A later feature redraws a screen
- **WHEN** an approved mockup redraws a screen that an earlier mockup shows
- **THEN** `design/mockups.md` points to the new page for that screen, and the earlier folder is not changed

### Requirement: Mockup tools
A mockup folder SHALL hold one page per screen or state, an index that shows each at its own width, and a
README with the status (a draft, or the approval and its date), the screens, the decisions and the known
gaps. `tools/design/new_mockup.py` SHALL start such a folder and `tools/check-mockups.mjs` SHALL check it.

#### Scenario: A mockup is started from a clone
- **WHEN** a contributor runs `tools/design/new_mockup.py` for a new feature with the names of its screens
- **THEN** `design/<feature>/` has a page per screen with the current app shell, an index and a README with the status `Draft`

#### Scenario: Adding a screen keeps the drawn ones
- **WHEN** the tool runs again for the same feature with one more screen
- **THEN** the new page is added to the index, and the existing pages and the README are not changed

#### Scenario: An incomplete mockup fails the check
- **WHEN** a page is missing from the index or the README, or loads a script, a remote file or a missing file
- **THEN** `tools/check-mockups.mjs` fails and names the page and the reason

### Requirement: Highlights stay inside rounded cards
The hover, selected and drop-target highlight of a tree row, and the hover of a clickable list
row, SHALL stay inside the rounded corners of the card that holds them; no square or
smaller-radius corner shows over the card's curve.

#### Scenario: Hovering the first row of a tree in a card
- **WHEN** a member hovers the first and then the last row of the tree on «Рахунки»
- **THEN** the highlight follows the card's rounded corners and nothing pokes over them

#### Scenario: Hovering the first row of a day card
- **WHEN** a member hovers the first row of the «Сьогодні» card on «Операції»
- **THEN** the highlight's top corners follow the card's rounded corners

### Requirement: Disabled icon buttons look disabled
A disabled icon button SHALL look disabled the way a disabled button does and react to neither
hover nor click.

#### Scenario: A disabled icon button
- **WHEN** a member hovers the disabled «вище» button of the first record of a lookup
- **THEN** it is shown dimmed beside the enabled «нижче» and gets no hover background

### Requirement: Content does not shift when a page scrolls
The scrolling content area SHALL keep room for its scroll bar whether or not the page scrolls, so
the content does not move sideways when a page grows long enough to scroll.

#### Scenario: A page grows a scroll bar
- **WHEN** a member switches «Категорії» from a short «Доходи» tab to a long «Витрати» tab
- **THEN** the tabs and the card stay where they were

### Requirement: Values keep their case in uppercase labels
A value shown inside an uppercase label (a version, an identifier) SHALL keep its own case; only
the label's words are upper-cased.

#### Scenario: The version in the user menu
- **WHEN** a user opens the user menu of version `0.3.0-2-ab12cd3`
- **THEN** the label reads «ВЕРСІЯ» in capitals and the version reads `0.3.0-2-ab12cd3` as written

### Requirement: Total rows share a baseline
In the totals table of «Аналітика», the label of a total row and its first amount SHALL share one
baseline.

#### Scenario: A total row in analytics
- **WHEN** a member reads the «Разом» row of «Витрати» on «Аналітика»
- **THEN** «Разом» and its amounts sit on one baseline

### Requirement: Fonts with Ukrainian letters
The UI font SHALL be IBM Plex Sans and the font of figures, tickers and codes IBM Plex Mono.
Both SHALL cover the Ukrainian alphabet (with і, ї, є, ґ and the apostrophe) and the hryvnia
sign ₴ in every weight the tokens use.

#### Scenario: Ukrainian text in one font
- **WHEN** a screen shows «Її ґанок, об'єднання, 1 234,50 ₴» in the UI font
- **THEN** every letter, digit and sign is drawn in IBM Plex Sans, none in a system font

### Requirement: Font files kept in the repository
The font files SHALL be in `design/fonts/`, only with the character ranges and weights the
product needs, declared in `design/tokens/fonts.css` for the mockups and the web app alike,
with their licence in `THIRD_PARTY_NOTICES.md`. Text SHALL stay readable in a system font
until they load.

#### Scenario: A mockup opened from a clone
- **WHEN** someone opens a mockup page of a fresh clone without a network connection
- **THEN** its text is drawn in the same fonts as in the web app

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
