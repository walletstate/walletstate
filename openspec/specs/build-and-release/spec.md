# build-and-release Specification

## Purpose

How changes are checked and shipped: the fast checks on every pull request, the full checks
(end-to-end tests and multi-arch images) before a release, versions and release notes from
the Conventional Commits history, and the private server and web images a release publishes.

## Requirements

### Requirement: Checks on every pull request
Every pull request into `main` SHALL run the fast checks: the check of the migration files
against the latest release, the server and codegen formatting
check, the server and codegen tests (including the database tests on PostgreSQL) and the web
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

### Requirement: Full checks before a release
The full checks — the fast checks, both images, the end-to-end tests against the compose stack
and the build of the server image for `linux/amd64` and `linux/arm64` — SHALL run on the
release pull request whenever it is created or updated, once the owner approves the runs of
the release bot's pull request, and on demand for any pull request (a `full-checks` label or a
manual run). Their result SHALL show on the pull request. They SHALL NOT run on every update
of `main`.

#### Scenario: Release pull request gets the full checks
- **WHEN** the release pull request is created or updated and the owner approves its runs
- **THEN** the full checks run on its head commit and their result is shown on it

#### Scenario: Full checks on demand
- **WHEN** a pull request gets the `full-checks` label, or the owner starts the full checks by hand for a branch
- **THEN** the full checks run on that branch's head commit

### Requirement: Versions and release notes
A release pull request SHALL be kept up to date from the Conventional Commits titles of the
commits merged into `main` since the last release: it SHALL hold the next version and the
`CHANGELOG.md` entry. While the version is `0.x`, a feature or a breaking change raises the
minor version and a fix the patch version; the first release is `0.1.0`. Merging the release
pull request SHALL create the `vX.Y.Z` tag on that commit and a GitHub Release with the same
notes. Nothing else creates a version.

#### Scenario: Merged changes appear in the release pull request
- **WHEN** a `feat:` and a `fix:` pull request are squash-merged into `main` after the last release
- **THEN** the release pull request proposes the next minor version and lists both in its changelog entry

#### Scenario: Merging the release pull request releases
- **WHEN** the owner merges the release pull request for `0.1.0`
- **THEN** the tag `v0.1.0` and the GitHub Release `v0.1.0` exist, and `CHANGELOG.md` has the `0.1.0` entry

#### Scenario: No release without the owner
- **WHEN** pull requests are merged into `main`
- **THEN** no tag, release or image is created until the release pull request is merged

### Requirement: What a release publishes
When a release is created, the server image and the web image SHALL be built for
`linux/amd64` and `linux/arm64` and published as `ghcr.io/walletstate/server` and
`ghcr.io/walletstate/web`, each tagged with the version `X.Y.Z` and `latest`.
The packages SHALL be private; a host pulls them after logging in to `ghcr.io` with a
read-only token. The server reports the same version at `/version`.

#### Scenario: Release images
- **WHEN** release `v0.1.0` is created
- **THEN** `ghcr.io/walletstate/server:0.1.0`, `:latest`, `ghcr.io/walletstate/web:0.1.0` and `:latest` exist for both platforms

#### Scenario: The image knows its version
- **WHEN** the released server image runs
- **THEN** `/version` answers `0.1.0`

#### Scenario: Private packages
- **WHEN** someone pulls a release image without logging in
- **THEN** the pull is refused
