# wallets-access-tokens Specification

## Purpose

Personal access tokens for AI assistants in the `wallets/access` area: a user creates a named token for one of their wallets or, as an administrator, for the global data, read-only or read-write, with an expiry of 30, 90 or 365 days or none, sees its secret once, lists and revokes their tokens; at most 20 per user; only a hash is stored; a wallet token is accepted only on `/api/mcp` and only while its user is a member of the wallet, an admin token only on `/api/admin/mcp` and only while its user is an administrator; and the «Доступ для AI» section of the profile in the web app.

## Requirements

### Requirement: Access token model
An access token ([domain-model.md](../../../../project/architecture/domain-model.md#accesstoken-wallets))
SHALL belong to one user and have a target: `Wallet`, one wallet of the user, or `Admin`, the global data, with no
wallet. The target is fixed at creation. A token carries a name (1–64 characters after trimming), a
scope (`Read` or `ReadWrite`), `createdAt`, an optional `expiresAt` and `lastUsedAt`. Its secret
SHALL be `wsat_` followed by 43 base64url characters of 32 bytes from a secure random source; only
the SHA-256 hash of the secret and its last 4 characters (the hint) are stored. A user SHALL hold
at most 20 tokens, of both targets together. Tokens created before targets existed are `Wallet` tokens.

#### Scenario: The secret is never stored
- **WHEN** a token is created
- **THEN** the database holds its SHA-256 hash and hint only, and no response other than the creation one, and no log line, contains the secret

#### Scenario: Tokens from before the targets
- **GIVEN** a token created by an earlier release
- **WHEN** the server is upgraded
- **THEN** the token is listed as a `Wallet` token of its wallet and still works on `/api/mcp`

### Requirement: Create an access token
`POST /api/access-tokens` (user route) SHALL take `{ name, target, scope, expiresInDays }`
(`target` is `{ kind: "Wallet", walletId }` or `{ kind: "Admin" }`; `expiresInDays` one of 30, 90, 365 or null for
no expiry), check that the caller is a member of the wallet, or an administrator for the target `Admin`, create the token and return `201` with `{ token, secret }` (the token view and its
secret), the only time the secret is returned.

Declared errors: `ValidationFailed` (Invalid, 400) for `name` and `expiresInDays`,
`AccessTokenWalletNotFound` (NotFound, 404) when the wallet does not exist or the caller is not
its member, `AccessTokenAdminRequired` (Forbidden, 403) when the target is `Admin` and the caller is not an administrator,
`AccessTokenLimitReached` (Conflict, 409) at 20 tokens.

#### Scenario: Creating a token returns its secret once
- **WHEN** a member creates a read-write token "Claude Code" for their wallet expiring in 90 days
- **THEN** the response is `201` with the token, its secret starting with `wsat_`, `expiresAt` 90 days after now, and the list afterwards shows the token without a secret

#### Scenario: Only for a wallet of the caller
- **WHEN** a user creates a token for a wallet they are not a member of, or for an unknown wallet id
- **THEN** the response is `404` with `AccessTokenWalletNotFound` in both cases and nothing is created

#### Scenario: An administrator creates an admin token
- **WHEN** an administrator creates a read-only token with the target `Admin`, even without having a wallet
- **THEN** the response is `201` with the token, its target `Admin` without a wallet, and its secret starting with `wsat_`

#### Scenario: Only administrators create admin tokens
- **WHEN** a user without the administrator role creates a token with the target `Admin`
- **THEN** the response is `403` with `AccessTokenAdminRequired` and nothing is created

#### Scenario: Limit of tokens
- **WHEN** a user with 20 tokens, `Wallet` and `Admin` together, creates another
- **THEN** the response is `409` with `AccessTokenLimitReached`

#### Scenario: Invalid fields
- **WHEN** the name is blank or `expiresInDays` is 7
- **THEN** the response is `400` with `ValidationFailed` naming `name` (`required`) or `expiresInDays` (`oneOf`)

### Requirement: List and revoke access tokens
`GET /api/access-tokens` (user route) SHALL return the caller's tokens of every wallet and of the target `Admin`, newest
first, each with `id`, `name`, `target` (with the wallet's id and name for `Wallet`), `scope`, `hint`, `createdAt`, `expiresAt`,
`lastUsedAt` and `expired`. `DELETE /api/access-tokens/{tokenId}` (user route) SHALL delete one
of the caller's tokens and return `204`; a revoked token stops working on the next request.

Declared errors: `AccessTokenNotFound` (NotFound, 404) for an unknown token or another user's.

#### Scenario: A user sees only their own tokens
- **WHEN** two members of one wallet each have a token
- **THEN** each user's list contains only their own token

#### Scenario: Revoking stops the token
- **WHEN** a user revokes a token and a client then calls the MCP endpoint with its secret
- **THEN** the revoke is `204` and the call is refused with `InvalidToken`

#### Scenario: Another user's token cannot be revoked
- **WHEN** a user revokes a token of another user
- **THEN** the response is `404` with `AccessTokenNotFound` and the token still works

#### Scenario: Admin tokens after a demotion
- **WHEN** a user who lost the administrator role lists their tokens
- **THEN** their `Admin` tokens are still listed and can be revoked

### Requirement: Token verification
A presented secret SHALL be accepted only on the MCP endpoint of its target (`/api/mcp` for `Wallet`,
`/api/admin/mcp` for `Admin`), and only when its hash matches a stored token that has not expired and whose user is still a
member of its wallet, or still an administrator for `Admin`; it then acts as that user, in that wallet or on the global
data, with the token's scope, and its `lastUsedAt` is updated at most once a
minute. An unknown or revoked secret, or one of the other target, is `InvalidToken` (401), an expired one `TokenExpired`
(401), a token of a former member `NotWalletMember` (403), an `Admin` token of a user who is not an administrator
`AdminRequired` (403). A secret SHALL NOT be accepted by any
other route, and a session token (JWT) SHALL NOT be accepted by either MCP endpoint. Changing the
password does not revoke access tokens.

#### Scenario: Expired token
- **WHEN** a client uses a token after its `expiresAt`
- **THEN** the MCP endpoint answers `401` with `TokenExpired`

#### Scenario: A member who left
- **WHEN** a token's user is no longer a member of its wallet
- **THEN** the MCP endpoint answers `403` with `NotWalletMember`

#### Scenario: An administrator who lost the role
- **GIVEN** an `Admin` token that works
- **WHEN** its user loses the administrator role and the token is used again
- **THEN** the endpoint answers `403` with `AdminRequired`, and the token works again if the role is given back

#### Scenario: Not a REST credential
- **WHEN** a client calls `GET /api/entries` with a `Wallet` token as the bearer, or `GET /api/admin/assets` with an `Admin` one
- **THEN** the response is `401` with `InvalidToken` in both cases

#### Scenario: Last use is recorded
- **WHEN** a token is used
- **THEN** its `lastUsedAt` in the list is the time of that use, to the minute

### Requirement: Access tokens on the profile
The profile screen SHALL have a section «Доступ для AI» listing the user's tokens (name, wallet
or «Адміністрування» for an `Admin` token, access «Лише читання» or «Читання і зміни», hint, created, last used or «Не використовувався»,
expiry or «Без терміну», an expired token marked «Протермінований») with «Відкликати» on each,
and «Створити токен». The create dialog asks for the name, the wallet (the user's wallets, the
current one preselected), the access (read-only preselected) and the expiry (90 days
preselected). After creation the dialog shows the secret once with «Копіювати», the endpoint URL
and two ready-to-copy snippets: the Claude Code command and a JSON config for other MCP clients;
closing it shows the token in the list. Revoking asks for confirmation. Mockups in
`design/access-tokens/`.

For an administrator the create dialog SHALL also ask what the token opens, «Гаманець» (preselected) or
«Адміністрування»; for «Адміністрування» there is no wallet field, the hints speak of the global data and, for
«Читання і зміни», say that changes reach every wallet. The endpoint URL and both snippets are the ones of the
token's target, and the admin server is named `walletstate-admin` in them. Mockups in `design/admin-access-tokens/`.

#### Scenario: Creating and copying a token
- **WHEN** a user creates a token on the profile
- **THEN** they see its secret and the connection snippets with it filled in, can copy them, and after closing the dialog the secret is no longer shown anywhere

#### Scenario: Empty list
- **WHEN** a user has no tokens
- **THEN** the section explains what a token is for and offers «Створити токен»

#### Scenario: Revoking from the profile
- **WHEN** a user confirms «Відкликати» on a token
- **THEN** the token disappears from the list

#### Scenario: Limit shown in the dialog
- **WHEN** creating fails with `AccessTokenLimitReached`
- **THEN** the dialog says the limit of 20 tokens is reached and to revoke one first

#### Scenario: The choice is for administrators
- **WHEN** a user without the administrator role opens the create dialog
- **THEN** it has no choice of what the token opens and creates a token for a wallet, as before

#### Scenario: Creating an admin token
- **WHEN** an administrator chooses «Адміністрування» and creates a token
- **THEN** the wallet field is gone, the dialog shows the secret, the address ending with `/api/admin/mcp` and snippets with the name `walletstate-admin`, and the list shows the token with «Адміністрування» in place of a wallet

#### Scenario: An administrator without a wallet
- **WHEN** an administrator who has no wallets opens the create dialog
- **THEN** a token for «Адміністрування» can be created, and one for a wallet cannot

#### Scenario: The role is gone when the dialog is sent
- **WHEN** creating fails with `AccessTokenAdminRequired`
- **THEN** the dialog says that only an administrator can create such a token and keeps the entered values

#### Scenario: Revoking an admin token
- **WHEN** a user asks to revoke an `Admin` token
- **THEN** the confirmation says that its clients lose access to «Адміністрування»
