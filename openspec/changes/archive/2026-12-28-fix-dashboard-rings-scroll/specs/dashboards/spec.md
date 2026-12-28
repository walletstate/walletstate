# dashboards — delta

## ADDED Requirements

### Requirement: Diagram beside its rows
In a card that shows a ring or two rings with their rows beside them («Розподіл балансу», «Топ категорій»), on a layout where cards have a height, the rows SHALL scroll while the head of the card and the
diagram keep their place, per the approved mockups (`design/fix-dashboard-rings-scroll/`). The head is what the card shows, its period and filter, and its total. The notes about the rows stand after them and scroll with them.

The diagram SHALL be drawn small enough to be seen whole in the height that is left. With several assets each diagram stays, under its own heading, while its own rows pass, and then gives way to the next one.

The card SHALL have one scrolling region, never one inside another; when it scrolls it is reached by the keyboard and named after the card. Where the rows stand under the diagram, in a card of one or two rows
of the grid, and on a phone, the card behaves as **Card grid** says.

#### Scenario: Long rows beside two rings
- **GIVEN** a «Розподіл балансу» card by accounts of width 6 and height 4, whose rows do not fit
- **WHEN** a member scrolls to the last row
- **THEN** the last row is seen, and the rings, the name of the split and the total are where they were

#### Scenario: One ring
- **GIVEN** a «Топ категорій» card as a ring by folders whose rows do not fit
- **WHEN** a member scrolls to the last row
- **THEN** the ring, the period and the links of the card are where they were

#### Scenario: By the keyboard
- **WHEN** a member moves the focus to the scrolling region of such a card and presses End
- **THEN** the last row is seen and the diagram is where it was

#### Scenario: Low card
- **WHEN** such a card has the height 3
- **THEN** the whole diagram is seen, smaller than in a taller card

#### Scenario: Several assets
- **GIVEN** a «Топ категорій» card on two rings with UAH and EUR
- **WHEN** a member scrolls from the rows of UAH to those of EUR
- **THEN** the rings of UAH stay until its rows end, and then those of EUR take their place

#### Scenario: Rows under the diagram
- **WHEN** such a card has the width 3, or is opened on a phone
- **THEN** the diagram scrolls away together with the card or the page, as before
