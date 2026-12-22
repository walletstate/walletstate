## ADDED Requirements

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
