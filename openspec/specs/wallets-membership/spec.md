# wallets-membership Specification

## Purpose

The wallets a user belongs to: creating a wallet with its creator as Owner, listing own
wallets, entering a wallet and reading the current one, re-checking membership on every
wallet request, the server-side guard of the wallet registry, and the web app's first-wallet
screen, wallet switcher and create-wallet dialog.

## Requirements

### Requirement: Create a wallet
`POST /api/wallets` (user route) SHALL take `{ name, zone }`, create a `Wallet`
([domain-model.md](../../project/architecture/domain-model.md#wallet-wallets)) with
the caller as `createdBy` and a `WalletUser` row making the caller its `Owner` in one
transaction, enter the new wallet for the caller (re-issue the auth cookie with a
`WalletContext`, keeping the token's expiry), and return the `Wallet` with `201`.
Wallet names are 1–64 characters after trimming; names need not be unique. `zone` follows the
rule of a wallet zone (`wallets-settings`).

Declared errors: `ValidationFailed` (Invalid, 400) for `name` and `zone`.

#### Scenario: Creating a wallet makes the caller its owner and enters it
- **WHEN** a signed-in user creates the wallet «Домашній» in `Europe/Kyiv`
- **THEN** the response is `201` with the wallet in that zone, the caller is its Owner, and the session's current wallet is the new wallet

#### Scenario: Wallet and owner membership are written together
- **WHEN** writing the owner membership fails after the wallet row was written
- **THEN** neither row remains

#### Scenario: Blank name is rejected
- **WHEN** a user creates a wallet with a blank name and the zone `Europe/Kiev`
- **THEN** the response is `400` with `ValidationFailed` naming `name` (`required`) and `zone`, and nothing is created

### Requirement: List own wallets
`GET /api/wallets` (user route) SHALL return the wallets the caller is a member of,
each with `id`, `name` and the caller's `role`, ordered by name. Other wallets SHALL
NOT appear, and the database SHALL hide them as well (see the isolation requirement).

#### Scenario: Only member wallets are listed
- **WHEN** a caller who belongs to wallets A and B lists wallets while C exists
- **THEN** the list has A and B with the caller's roles and not C

#### Scenario: No wallets yet
- **WHEN** a user who belongs to no wallet lists wallets
- **THEN** the list is empty

### Requirement: Enter a wallet and get the current wallet
`POST /api/wallets/{walletId}/enter` (user route) SHALL, when the caller is a member,
re-issue the auth cookie with a `WalletContext` for that wallet, keeping the token's
expiry, and return the `Wallet` with `200`. `GET /api/wallets/current` (wallet route)
SHALL return the wallet of the caller's `WalletContext`. A `Wallet` in every response has
`id`, `name`, `zone` (see `wallets-settings`), `displayAsset` (the reporting currency's
`AssetId` or null, see `wallets-wallet-assets`), `createdBy` and `createdAt`; a new wallet has no `displayAsset`.

Declared errors: `WalletNotFound` (NotFound, 404) — for a wallet that does not exist and
for one the caller does not belong to, so membership of others is not revealed.

#### Scenario: Member enters a wallet
- **WHEN** a member of wallet W enters it
- **THEN** the response is W, and the session's current wallet becomes W with the same expiry

#### Scenario: Non-member cannot enter
- **WHEN** a user enters a wallet they do not belong to, or an unknown id
- **THEN** the response is `404` with `WalletNotFound` in both cases and the cookie is unchanged

#### Scenario: Current wallet needs a wallet context
- **WHEN** a signed-in user without a current wallet requests the current wallet
- **THEN** the response is `401` with `WalletContextRequired`

#### Scenario: Current wallet carries the reporting currency
- **GIVEN** UAH is W's reporting currency
- **WHEN** a member of W requests the current wallet
- **THEN** the response has `displayAsset` UAH

### Requirement: Membership is re-checked on wallet requests
Every wallet route SHALL check, through the wallets module, that the user of the
`WalletContext` is still a member of its wallet; the check replaces the foundation's
allow-all placeholder.

#### Scenario: Removed member is refused
- **WHEN** a token carries a wallet the user no longer belongs to
- **THEN** wallet routes answer `403` with `NotWalletMember`

### Requirement: First wallet and switching in the web app
The web app SHALL send a signed-in user without wallets to a first-wallet screen
(`/welcome`), enter the last used wallet (or the first in the list) when the session has
no current wallet, show the user's wallets in the shell's switcher, switch wallets from
it, and create a wallet from it in a dialog, per the approved mockups in
`design/sign-in-and-wallets/mockup/` (the README links the Design Artifact). The switcher and the
first-wallet screen also lead to joining by a code (`design/wallet-membership/`). A new wallet
(on `/welcome` or from the switcher) gets the browser's zone without asking: the browser's zone
when it is supported, else the supported zone it links to (`GET /api/zones`), else `Etc/UTC`;
it is changed later on «Налаштування».

#### Scenario: New wallet takes the browser's zone
- **GIVEN** a browser that reports its zone as `Europe/Kiev`
- **WHEN** the user creates a wallet
- **THEN** the wallet's zone is `Europe/Kyiv`

#### Scenario: First wallet after registration
- **WHEN** a new user finishes registration
- **THEN** they see «Створіть перший гаманець», and after creating it they are on Головна with that wallet in the switcher

#### Scenario: First wallet is a shared one
- **WHEN** a user without wallets chooses to join by a code on the first-wallet screen
- **THEN** the join screen opens, and after joining they are on Головна without creating a wallet

#### Scenario: Last used wallet is entered on sign-in
- **WHEN** a user with wallets A and B, last in B, signs in again
- **THEN** they land in wallet B

#### Scenario: Switching wallets
- **WHEN** the user picks another wallet in the switcher
- **THEN** the switcher shows it, the page reloads its data for that wallet, and a reload keeps it

#### Scenario: Creating a wallet from the switcher
- **WHEN** the user chooses «Створити гаманець», enters a name and confirms
- **THEN** the dialog closes, the new wallet is current, and a toast confirms it

#### Scenario: Blank wallet name
- **WHEN** the user confirms the dialog with an empty name
- **THEN** the field shows «Вкажіть назву гаманця.» and no request is sent

### Requirement: Wallet registry is guarded by the server
`wallets`, `wallet_users` and `wallet_invites` (the wallet registry) SHALL be guarded by the server, not
by Row-Level Security. Only the wallet management area SHALL read or write them. A query
for a user route SHALL be filtered by the caller's user, except joining, which finds an invite by
its exact code. A query for a wallet route SHALL
be filtered by the current wallet. A wallet token SHALL be issued only after the caller's
membership is found or written, and every wallet request SHALL re-check it.

#### Scenario: Another user's wallets are not listed
- **WHEN** user U lists wallets while user V has wallets U does not belong to
- **THEN** only U's wallets are returned

#### Scenario: A non-member cannot enter a wallet
- **WHEN** user U enters a wallet of user V that U does not belong to
- **THEN** the response is `404` with `WalletNotFound` and no wallet token is issued

#### Scenario: The current wallet is the token's wallet
- **WHEN** a member of wallets A and B, holding a token for A, gets the current wallet
- **THEN** wallet A is returned

#### Scenario: Creating an invite touches only the current wallet
- **GIVEN** expired invites in wallets A and B
- **WHEN** a member of both, holding a token for A, creates an invite
- **THEN** the invite is for A, A's expired invites are deleted and B's are not

### Requirement: Create an invite
`POST /api/wallets/current/invites` (wallet route, no body) SHALL create a `WalletInvite`
([domain-model.md](../../project/architecture/domain-model.md#walletinvite-wallets)) for the
current wallet with the caller as `createdBy` and return `{ code, validTo }` with `201`. `validTo`
is 24 hours after creation. `code` is 12 characters from `A`–`Z` and `2`–`9` without `I` and `O`,
drawn from a cryptographically secure source and unique across wallets. Each call creates another
invite; earlier ones stay valid. Creating an invite SHALL also delete the wallet's invites that
have expired.

Authorization: any member of the current wallet.

#### Scenario: Member creates an invite
- **WHEN** a member of W who is not its Owner creates an invite
- **THEN** the response is `201` with a 12-character `code` and `validTo` 24 hours from now

#### Scenario: Invite needs a wallet context
- **WHEN** a signed-in user without a current wallet creates an invite
- **THEN** the response is `401` with `WalletContextRequired`

#### Scenario: Earlier invites stay valid
- **GIVEN** an invite with code A created an hour ago
- **WHEN** a member creates another invite with code B
- **THEN** both A and B can be used to join

### Requirement: Join a wallet by code
`POST /api/wallets/join` (user route) SHALL take `{ code }` and, when it is the code of an unexpired
invite, in one transaction add the caller to the invited wallet as a `Member` and delete the invite;
then enter the wallet for the caller (re-issue the auth cookie with a `WalletContext`, keeping the
token's expiry) and return the `Wallet` with `200`. Letter case, spaces and hyphens in `code` SHALL
be ignored. Joining SHALL NOT depend on `REGISTRATION_ENABLED`. An invite SHALL add at most one
member, also when it is used at the same time by several users. A refused join changes nothing:
no membership, the invite stays, the cookie is unchanged.

Declared errors: `ValidationFailed` (Invalid, 400) when `code` does not have the form of a code;
`InviteNotFound` (NotFound, 404) for a code that does not exist or was used; `InviteExpired`
(Forbidden, 403); `AlreadyWalletMember` (Conflict, 409). Errors SHALL NOT tell the wallet's name or id,
except `AlreadyWalletMember`, which carries the wallet id.

#### Scenario: User joins with a code
- **GIVEN** an unexpired invite of W with code `K7MPQ2RTX9AB`, and a user who belongs to no wallet
- **WHEN** the user joins with `k7mp-q2rt-x9ab`
- **THEN** the response is `200` with W, the user is a `Member` of W, their session's current wallet is W with the same expiry, and W is in their wallets list

#### Scenario: Code works once
- **GIVEN** an invite that a user has joined with
- **WHEN** another user joins with the same code
- **THEN** the response is `404` with `InviteNotFound` and they are not a member

#### Scenario: Two users join with one code at the same time
- **WHEN** two users send the same unexpired code at the same time
- **THEN** exactly one of them becomes a member and the other gets `404` with `InviteNotFound`

#### Scenario: Expired code
- **GIVEN** an invite whose `validTo` is now or in the past
- **WHEN** a user joins with its code
- **THEN** the response is `403` with `InviteExpired` and they are not a member

#### Scenario: Unknown and malformed codes
- **WHEN** a user joins with a well-formed code that no invite has, and then with `abc`
- **THEN** the responses are `404` with `InviteNotFound` and `400` with `ValidationFailed` naming `code`

#### Scenario: Member uses a code of their own wallet
- **GIVEN** an unexpired invite of W
- **WHEN** a member of W joins with its code
- **THEN** the response is `409` with `AlreadyWalletMember`, their role does not change, and another user can still join with the code

#### Scenario: Joining with registration closed
- **GIVEN** the server runs with `REGISTRATION_ENABLED=false`
- **WHEN** an existing user joins with an unexpired code
- **THEN** the response is `200` and they are a `Member`

#### Scenario: Joining needs sign-in
- **WHEN** a signed-out visitor sends a code
- **THEN** the response is `401` and the invite stays valid

### Requirement: Inviting and joining in the web app
The web app SHALL let members invite and users join, per the approved mockups in
`design/wallet-membership/`.

**Inviting.** «Налаштування» SHALL have a card «Спільний доступ» with «Запросити», for every
member, and the warning that whoever joins sees and edits everything in the wallet. It creates an invite and opens a dialog with the code in groups of four
(`K7MP-Q2RT-X9AB`), the time until which it works (in the wallet's zone), the note that it works
once, the warning that the code is not shown again, «Скопіювати посилання» and «Скопіювати код». The link is the app's address
with `/join#<code>`: the code is in the fragment, so it is not sent to the server with page requests.

**Joining.** `/join` SHALL be a screen outside the shell with a «Код запрошення» field and
«Приєднатися», reached by the link (the field is filled in), by «Приєднатися за кодом» in the
switcher and by a link on the first-wallet screen. Opening the link SHALL NOT join by itself: the
user confirms. A signed-out visitor goes to sign-in and returns to the screen with the code after
signing in or registering. After joining, the app is on Головна in the joined wallet and a toast
names it. Errors are shown under the field by code; with `AlreadyWalletMember` the screen offers to
open that wallet. «Скасувати» goes back to the app, or to the first-wallet screen for a user without
wallets.

#### Scenario: Member shares a link
- **WHEN** a member presses «Запросити» on «Налаштування» and then «Скопіювати посилання»
- **THEN** the clipboard has the app's `/join#K7MP-Q2RT-X9AB` address and a toast confirms it

#### Scenario: Invited user joins by the link
- **GIVEN** a signed-out user without wallets, and registration closed
- **WHEN** they open the link, sign in and press «Приєднатися»
- **THEN** the code was already in the field, and they are on Головна with the shared wallet in the switcher

#### Scenario: Joining from the switcher
- **GIVEN** a user with their own wallet
- **WHEN** they choose «Приєднатися за кодом» in the switcher, type the code and confirm
- **THEN** the joined wallet is current and the switcher lists both wallets

#### Scenario: Expired link
- **WHEN** a user confirms the join screen with an expired code
- **THEN** the field shows that the code has expired and to ask for a new one, and they stay on the screen

#### Scenario: Own link
- **WHEN** a member opens their own wallet's link and confirms
- **THEN** the screen says they already belong to the wallet and offers to open it
