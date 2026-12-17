## ADDED Requirements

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
