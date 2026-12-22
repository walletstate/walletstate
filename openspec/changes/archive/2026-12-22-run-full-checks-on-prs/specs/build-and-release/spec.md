## RENAMED Requirements

- FROM: `### Requirement: Full checks before a release`
- TO: `### Requirement: Full checks on every pull request`

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Pinned actions
Every third-party action a workflow uses SHALL be pinned to a full commit SHA with its
version in a comment, and updates of the pins SHALL come as pull requests.

#### Scenario: An action's tag moves
- **WHEN** the tag of a used action is moved to another commit
- **THEN** the workflows keep running the pinned commit until a pull request changes the pin
