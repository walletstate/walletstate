## MODIFIED Requirements

### Requirement: Checks on every pull request
Every pull request into `main` SHALL run the fast checks: the check of the migration files
against the latest release, the server and codegen formatting
check, the server and codegen tests (including the database tests on PostgreSQL), the check of
the generated design pages against their generators and the web
check (format, lint, types, unit tests, translations). Their result SHALL be shown on the pull
request. Pushes to `main` alone SHALL NOT run them again.

#### Scenario: A pull request is checked
- **WHEN** a pull request into `main` is opened or updated
- **THEN** the fast checks run on its head commit and their pass or fail is shown on the pull request

#### Scenario: A failing test is visible before merging
- **WHEN** a pull request breaks a server test or the web check
- **THEN** the pull request shows the failed check before anyone merges it

#### Scenario: An edited released migration is visible before merging
- **WHEN** a pull request changes a migration file of the latest release
- **THEN** the pull request shows the failed check before anyone merges it

#### Scenario: A design page edited by hand is visible before merging
- **WHEN** a pull request edits a generated design page without its definition, or adds a colour token or a
  component page that the Design System Artifact generator does not describe
- **THEN** the pull request shows the failed check before anyone merges it
