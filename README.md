# WalletState

> State of your wallet, online.

WalletState is a personal-finance and investment tracker built on a
**double-entry ledger**: spending, income, transfers, currency exchanges,
deposits, bonds and crypto in one model, valued in any currency. It is
self-hostable and designed as a multi-tenant service where each **wallet** is an
isolated tenant shared by its members.

## Status

🚧 **Pre-1.0.** `main` has the double-entry ledger with versioned entries, accounts,
assets and prices loaded daily from public sources, deposits, bonds and funds with payment schedules,
categories analytics, imports through webhooks with an Unsorted queue that merges own transfers,
wallets shared by invitation, and MCP servers for AI assistants, one for a wallet and one for the global data, with access tokens. Releases are listed in `CHANGELOG.md` and on
GitHub; what is planned is a set of OpenSpec proposals (`openspec list`). Migrations of a released
version never change, so a deployment upgrades in place.

## Develop

Prerequisites: JDK 25, sbt, Docker (tests use Testcontainers).

```bash
sbt "scalafmtCheckAll; test"                                   # format check + all server tests
sbt "reload; server/Docker/publishLocal" && docker compose up -d db server  # run locally on :8081
sbt updateContract                                             # accept a contract change: regenerate the web clients
```

- API docs: <http://localhost:8081/api/docs>; health: `/health/live`, `/health/ready`.
- Administrators manage the global asset catalogue (a fresh deployment has none) and the
  users. Administrators grant and revoke the role in the app (`/admin/users`).
- Bootstrap administrator, for a deployment with registration closed: set
  `BOOTSTRAP_ADMIN_USERNAME` and `BOOTSTRAP_ADMIN_PASSWORD_HASH` (both or the server does not
  start). On every start the account is created if missing, or the existing user of that
  username is given the `Admin` role; the password is set only when the account is created,
  so a later change by its owner is kept. The value is an argon2id hash, never the password:

  ```bash
  docker run --rm alpine sh -c "apk add -q argon2 && echo -n 'the password' \
    | argon2 \$(head -c8 /dev/urandom | od -An -tx1 | tr -d ' \n') -id -t 2 -k 19456 -p 1 -e"
  ```

  In `docker-compose.yml` or an `.env` file write every `$` of the hash as `$$`.
- Configuration: `server/src/main/resources/application.conf`, every value overridable
  by environment variable; `AUTH_TOKEN_SECRET` has no default.
- `tools/check-build-guards.sh` and `tools/check-image.sh` verify the build and the
  multi-arch image; `sbt server/releaseImage` publishes the image only for a `vX.Y.Z` tag.

## Spec-driven development

We use [OpenSpec](https://github.com/Fission-AI/OpenSpec): every feature starts as
a proposed **change** (`openspec/changes/<name>/` — proposal, specs, design,
tasks) and is archived into a **capability spec** (`openspec/specs/<capability>/`)
once built.

Start here:

- [Product overview](openspec/project/product-overview.md)
- [Constitution](openspec/project/constitution.md) — non-negotiable principles
- [Domain model](openspec/project/architecture/domain-model.md)
- [Coding rules](openspec/project/architecture/coding-rules.md)
- [Tech stack](openspec/project/architecture/tech-stack.md)
- [Monorepo structure](openspec/project/architecture/monorepo-structure.md)
- Planned features: `openspec list`

## License

WalletState is free software under the [GNU Affero General Public License v3.0](LICENSE): you may
use, study, change and share it, also run it as a service for others; whoever runs a changed version
for users over a network must offer them its source. Third-party material it includes and its
licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The licence covers the code, not the name: the name **WalletState** and its logo identify this
project. A fork or a service built on it should carry a name and logo of its own and must not
suggest it is WalletState or endorsed by it.
