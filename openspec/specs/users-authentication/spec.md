# users-authentication Specification

## Purpose

Who is signed in: open or closed username-and-password registration, sign-in with an
optional remember-me lifetime, the session and sign-out over an HttpOnly cookie, the
public sign-in options, argon2id password storage, and the web app's sign-in and
registration screens.

## Requirements

### Requirement: Registration
`POST /api/auth/register` (public) SHALL take `{ username, displayName, password }`,
create a `User` ([domain-model.md](../../project/architecture/domain-model.md#user-users))
and its credentials in one transaction, sign the new user in as on sign-in without
remember-me, and return the `Session` with `201`. Usernames are 3–32 characters of
`a–z`, `0–9`, `.`, `_`, `-`, compared and stored in lower case; display names are 1–64
characters after trimming; passwords are 8–128 characters with no composition rules.
Registration SHALL be refused while `REGISTRATION_ENABLED=false`.

Declared errors: `ValidationFailed` (Invalid, 400) for `username`, `displayName` and
`password`, `UsernameTaken` (Conflict, 409), `RegistrationClosed` (Forbidden, 403).

#### Scenario: Registering creates the account and signs in
- **WHEN** a visitor registers with an unused username, a display name and a valid password
- **THEN** the response is `201` with the session of the new user and no current wallet, and the auth cookie is set

#### Scenario: Username is case-insensitive
- **WHEN** `John` registers and later `john` tries to register
- **THEN** the second registration is refused with `UsernameTaken` and nothing is created

#### Scenario: Invalid fields are named
- **WHEN** the username has a space, the display name is blank or the password has 7 characters
- **THEN** the response is `400` with `ValidationFailed` naming `username` (`pattern`), `displayName` (`required`) or `password` (`minLength` 8) respectively, and nothing is created

#### Scenario: Registration can be closed
- **WHEN** the server runs with `REGISTRATION_ENABLED=false` and a visitor registers
- **THEN** the response is `403` with `RegistrationClosed` and nothing is created

#### Scenario: Passwords are never exposed
- **WHEN** two accounts register with the same password
- **THEN** their stored hashes differ (argon2id, per-hash salt), and no response or log line contains a password or a hash

### Requirement: Sign-in
`POST /api/auth/sign-in` (public) SHALL take `{ username, password, rememberMe }`, verify
the password against the stored hash, issue a token carrying a `UserContext` with the
remember-me lifetime when `rememberMe` is true and the default lifetime otherwise, set
it as the auth cookie and return the `Session` with `200`. An unknown username and a
wrong password SHALL be indistinguishable in response and timing.

Declared errors: `InvalidCredentials` (Forbidden, 403).

#### Scenario: Correct credentials sign in
- **WHEN** a registered user signs in with the right password
- **THEN** the response is `200` with their session and the auth cookie is set

#### Scenario: Wrong password or unknown user
- **WHEN** someone signs in with a wrong password or an unknown username
- **THEN** the response is `403` with `InvalidCredentials` in both cases and no cookie is set

#### Scenario: Remember-me selects the long lifetime
- **WHEN** a user signs in with `rememberMe` true, and another time with it false
- **THEN** the session's `expiresAt` follows the remember-me lifetime the first time and the default lifetime the second

### Requirement: Session and sign-out
`GET /api/auth/session` (user route) SHALL return the `Session`: the signed-in `User`
(`id`, `username`, `displayName`, `role`), the current wallet id or null, and the token's
`expiresAt`. The role is read when the session is requested, so the web shows admin
actions as soon as the role changes. `POST /api/auth/sign-out` (public) SHALL clear the
auth cookie and return `204`. The auth cookie SHALL be `HttpOnly`, `SameSite=Lax`, path
`/`, `Secure` when the request reached the server over HTTPS (directly or per
`X-Forwarded-Proto`), and expire with the token.

#### Scenario: Session of a signed-in user
- **WHEN** a signed-in user without a current wallet requests the session
- **THEN** the response has their user with their role, a null wallet and the token's expiry

#### Scenario: No session without a token
- **WHEN** the session is requested without a token or with an expired one
- **THEN** the response is `401` with `NoToken` or `TokenExpired`

#### Scenario: Sign-out clears the cookie
- **WHEN** a signed-in user signs out
- **THEN** the response is `204` and the auth cookie is removed

#### Scenario: Cookie is secure behind HTTPS
- **WHEN** a user signs in through a proxy that sets `X-Forwarded-Proto: https`
- **THEN** the auth cookie is `Secure`, `HttpOnly` and `SameSite=Lax`

### Requirement: Sign-in options
`GET /api/auth/options` (public) SHALL return `{ registrationEnabled, rememberMeDays }`
so the screens can show a closed registration and the remember-me lifetime before the
user submits. The default remember-me lifetime is 30 days (`AUTH_REMEMBER_ME_TTL`).

#### Scenario: Options reflect the configuration
- **WHEN** the server runs with registration closed and the default remember-me lifetime
- **THEN** the options say `registrationEnabled: false` and `rememberMeDays: 30`

### Requirement: Sign-in and registration screens
The web app SHALL provide sign-in (`/sign-in`) and registration (`/register`) screens
per the approved mockups in `design/sign-in-and-wallets/mockup/` (the README links the
Design Artifact), restore the session when it loads, and send unauthenticated visitors of
protected pages to sign-in with the page as return target.

#### Scenario: Sign in and return to the requested page
- **WHEN** a signed-out user opens `/accounts`, signs in on the sign-in screen
- **THEN** they land on `/accounts`

#### Scenario: Wrong password message
- **WHEN** the user signs in with a wrong password
- **THEN** the form shows «Неправильне ім'я користувача або пароль.» above the button and keeps the username

#### Scenario: Registration field errors
- **WHEN** the user registers with a taken username or a 7-character password
- **THEN** the message appears under the username or password field

#### Scenario: Closed registration
- **WHEN** registration is closed on the server
- **THEN** the registration screen says registration is closed and links to sign-in

#### Scenario: Session restored on reload
- **WHEN** a signed-in user reloads any page
- **THEN** they stay on it, signed in, in the same wallet

#### Scenario: Sign out from the user menu
- **WHEN** the user chooses «Вийти» in the user menu
- **THEN** they land on the sign-in screen and protected pages redirect there again

### Requirement: System role
Every `User` ([domain-model.md](../../project/architecture/domain-model.md#user-users))
SHALL have a system `role`: `User` (the default for every registration) or `Admin`. The
role is not wallet membership: it grants the admin routes (e.g. managing global assets and
users) and nothing inside wallets. Administrators grant and revoke it in the app
(`users-user-management`); the configured bootstrap administrator is given it at start-up.

Admin routes SHALL re-check the caller's current role on every request, so a role granted or
revoked takes effect without signing in again. A caller without the `Admin` role SHALL get
`403` with `AdminRequired` (Forbidden), an auth-middleware error common to every admin route,
in the same `{ error, message, details }` shape as the other auth errors.

#### Scenario: New users are not admins
- **WHEN** a visitor registers
- **THEN** their session's user has the role `User`

#### Scenario: Role set in the database applies at once
- **WHEN** a signed-in user's role is set to `Admin` in the database and they call an admin route with their existing token
- **THEN** the request is allowed

#### Scenario: Granted role applies at once
- **WHEN** an administrator grants `Admin` to a signed-in user and that user calls an admin route with their existing token
- **THEN** the request is allowed

#### Scenario: Admin route without the role
- **WHEN** a signed-in user with the role `User` calls an admin route
- **THEN** the response is `403` with `AdminRequired`

#### Scenario: Admin route without a token
- **WHEN** an admin route is called without a token
- **THEN** the response is `401` with `NoToken`

### Requirement: Token revocation by password change
Every authenticated request (user, wallet and admin routes) SHALL reject a token issued
before the user's password last changed, by their own change or an administrator's, with
`401` and `TokenRevoked` (Unauthorized), an auth-middleware error in the same
`{ error, message, details }` shape as the other auth errors. The comparison uses the token's
issue time in whole seconds against the change time truncated to seconds, so a token issued
in the same second as the change stays valid. The web app treats `TokenRevoked` like an
expired token: it goes to sign-in with the page as return target.

#### Scenario: Old token after a password change
- **GIVEN** a token issued before the user's password changed
- **WHEN** it is used on any user, wallet or admin route
- **THEN** the response is `401` with `TokenRevoked`

#### Scenario: Token issued after the change
- **WHEN** the user signs in after the password change and uses the new token
- **THEN** the request is allowed
