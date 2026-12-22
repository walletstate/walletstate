# build-and-release Specification

## Purpose

How changes are checked and shipped: the fast checks and the full checks (end-to-end tests
and multi-arch images) on every pull request, versions and release notes from
the Conventional Commits history, and the private server and web images a release publishes.

## Requirements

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

### Requirement: Full checks on every pull request
Beside the fast checks, every pull request into `main` SHALL run the full checks: the
end-to-end tests against the compose stack built from both images, and the build of the
server and web images for `linux/amd64` and `linux/arm64`. Their result SHALL show on the
pull request. On the release pull request they run once the owner approves the runs of the
release bot. They can also be started by hand for a branch. They SHALL NOT run on every
update of `main`.

#### Scenario: A pull request gets the full checks
- **WHEN** a pull request into `main` is opened or updated
- **THEN** the end-to-end tests and the image builds run on its head commit and their result is shown on it

#### Scenario: Release pull request gets the full checks
- **WHEN** the release pull request is created or updated and the owner approves its runs
- **THEN** the full checks run on its head commit and their result is shown on it

#### Scenario: Full checks on demand
- **WHEN** the owner starts the full checks by hand for a branch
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

### Requirement: Pinned actions
Every third-party action a workflow uses SHALL be pinned to a full commit SHA with its
version in a comment, and updates of the pins SHALL come as pull requests.

#### Scenario: An action's tag moves
- **WHEN** the tag of a used action is moved to another commit
- **THEN** the workflows keep running the pinned commit until a pull request changes the pin
