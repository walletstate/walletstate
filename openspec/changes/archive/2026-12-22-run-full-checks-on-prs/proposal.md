## Why

The full checks ran on CI only for the release pull request, to save the free runner minutes of a private
repository. The repository is public now, so standard runners are free, and a failing e2e test or image build can show
on the pull request that causes it. A public repository also makes the workflows a better target: the release
workflow can write to the repository and publish images, and it used third-party actions by tags that can move.

## What Changes

- The end-to-end tests and the multi-arch image build run on every pull request into `main`, beside the fast checks.
- The `full-checks` label has no meaning any more; the release pull request no longer gets it.
- Every action is pinned to a commit SHA, with its version in a comment; Dependabot proposes updates monthly.
- Locally, e2e is needed only when a change touches screens or e2e tests.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `build-and-release`: when the full checks run, pinned actions

## Impact

- **CI:** `.github/workflows/`, `.github/dependabot.yml`, `release-please-config.json`
- **Rules:** `CLAUDE.md`, the `/change` skill, `monorepo-structure.md`
- No server, web, contract or migration change
