# Publish public images

## Why

The repository is public, and so are its two image packages, `ghcr.io/walletstate/server` and
`ghcr.io/walletstate/web`. The spec still says they are private and that a pull without logging
in is refused. The owner decided that they stay public.

## What Changes

- The packages are public: a host pulls a release image without logging in.
- The tech stack and monorepo structure docs say the same. The CI row of the tech stack says that
  e2e and the images run on every pull request, as the workflow and the spec already do.

No workflow or setting changes: the packages are already public.

## Capabilities

### Modified Capabilities

- `build-and-release`: the visibility of the published packages.

## Impact

Documents only.
