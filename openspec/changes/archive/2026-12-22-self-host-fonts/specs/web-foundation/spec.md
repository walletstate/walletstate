## ADDED Requirements

### Requirement: No requests to other hosts
The web app SHALL load everything it needs, fonts included, from its own origin. The web image
SHALL serve the font files with a one-year immutable cache, because the build names them by
their content, and SHALL answer 404 for a font file it does not have.

#### Scenario: Clean load
- **WHEN** a user with an empty browser cache opens the sign-in screen, registers and goes through the main screens
- **THEN** every request goes to the origin of the app

#### Scenario: Fonts are cached
- **WHEN** the browser requests a font file of the app
- **THEN** the response is a font with `Cache-Control: public, max-age=31536000, immutable`
