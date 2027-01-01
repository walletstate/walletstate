## MODIFIED Requirements

### Requirement: What a release publishes
When a release is created, the server image and the web image SHALL be built for
`linux/amd64` and `linux/arm64` and published as `ghcr.io/walletstate/server` and
`ghcr.io/walletstate/web`, each tagged with the version `X.Y.Z` and `latest`.
The packages SHALL be public: a host pulls them without logging in. The server reports
the same version at `/version`.

#### Scenario: Release images
- **WHEN** release `v0.1.0` is created
- **THEN** `ghcr.io/walletstate/server:0.1.0`, `:latest`, `ghcr.io/walletstate/web:0.1.0` and `:latest` exist for both platforms

#### Scenario: The image knows its version
- **WHEN** the released server image runs
- **THEN** `/version` answers `0.1.0`

#### Scenario: Public packages
- **WHEN** someone pulls a release image without logging in
- **THEN** the image is pulled
