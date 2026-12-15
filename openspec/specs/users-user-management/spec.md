# users-user-management Specification

## Purpose

Managing accounts after registration: a user's own profile (username, display name) and
password, administrators' management of users (the system role and setting another user's
password), the configured bootstrap administrator, and the web app's profile and users screens.

## Requirements

### Requirement: Update own profile
`PUT /api/users/me` (user route) SHALL take `{ username, displayName }` and update only the
caller's own `User`. There is no user id in the path or body: the user comes from the token.
Both fields follow the registration rules (`users-authentication`). The response is the
updated `User` with `200`. A username change takes effect at once for sign-in; it does not
revoke tokens.

Declared errors: `ValidationFailed` (Invalid, 400) for `username` and `displayName`,
`UsernameTaken` (Conflict, 409).

#### Scenario: Changing the display name
- **WHEN** a signed-in user saves the display name «John Doe»
- **THEN** the response is `200` with the updated user, and their session shows the new name

#### Scenario: Changing the username
- **WHEN** a signed-in user changes their username from `john` to `John.D`
- **THEN** the user is stored as `john.d`, signing in as `john.d` works, and signing in as `john` fails with `InvalidCredentials`

#### Scenario: Keeping the own username is not a conflict
- **WHEN** a user saves their profile with their unchanged username and a new display name
- **THEN** the response is `200`

#### Scenario: Taken username
- **WHEN** a user changes their username to one another account already has, in any case
- **THEN** the response is `409` with `UsernameTaken` and the profile is unchanged

#### Scenario: Invalid fields
- **WHEN** the username has a space or the display name is blank
- **THEN** the response is `400` with `ValidationFailed` naming the field, and the profile is unchanged

### Requirement: Change own password
`POST /api/users/me/password` (user route) SHALL take `{ currentPassword, newPassword }`,
verify `currentPassword` against the caller's stored hash, store a new argon2id hash of
`newPassword` (8–128 characters) and mark the time of the change. Every token of the user
issued before the change SHALL stop working (`users-authentication`). The response is `204`
with a fresh auth cookie carrying the caller's current context (wallet included) and the
same expiry, so the device that changed the password stays signed in.

Declared errors: `ValidationFailed` (Invalid, 400) for `newPassword`, `InvalidCredentials`
(Forbidden, 403) when `currentPassword` is wrong.

#### Scenario: Password changed
- **WHEN** a user changes their password with the right current password
- **THEN** the response is `204` with a new auth cookie, signing in with the new password works, and with the old one fails

#### Scenario: Other devices are signed out
- **GIVEN** a user signed in on two devices
- **WHEN** they change the password on the first
- **THEN** the first device keeps working, and the second device's next request is `401` with `TokenRevoked`

#### Scenario: Wrong current password
- **WHEN** a user submits a wrong current password
- **THEN** the response is `403` with `InvalidCredentials`, the stored hash is unchanged and no token is revoked

#### Scenario: Short new password
- **WHEN** the new password has 7 characters
- **THEN** the response is `400` with `ValidationFailed` naming `newPassword` (`minLength` 8) and nothing changes

### Requirement: Users list for administrators
`GET /api/admin/users` (admin route) SHALL return every user as
`{ id, username, displayName, role, createdAt }`, ordered by username. No credential
material is returned.

#### Scenario: Administrator lists users
- **WHEN** an administrator requests the users list
- **THEN** the response is `200` with all users ordered by username, each with role and registration date

#### Scenario: Not an administrator
- **WHEN** a user with the role `User` requests the list
- **THEN** the response is `403` with `AdminRequired`

### Requirement: Granting and revoking the administrator role
`PUT /api/admin/users/{userId}/role` (admin route) SHALL take `{ role }` (`User` or `Admin`),
set that user's system role and return the updated user with `200`. Setting the role a user
already has is accepted and changes nothing. Revoking `Admin` from the only remaining
administrator SHALL be refused, including when it is the caller's own role; the check and the
update happen in one transaction so two concurrent revocations cannot leave no
administrator. The new role applies at once, because admin routes re-check the role on every
request.

Declared errors: `UserNotFound` (NotFound, 404), `LastAdmin` (Conflict, 409).

#### Scenario: Granting the role
- **WHEN** an administrator grants `Admin` to `olena`
- **THEN** the response is `200` with her role `Admin`, and her next admin request is allowed with her existing token

#### Scenario: Revoking the role
- **GIVEN** two administrators
- **WHEN** one revokes `Admin` from the other
- **THEN** the other's next admin request is `403` with `AdminRequired`

#### Scenario: The last administrator keeps the role
- **GIVEN** exactly one administrator
- **WHEN** they revoke their own `Admin` role
- **THEN** the response is `409` with `LastAdmin` and the role is unchanged

#### Scenario: Unknown user
- **WHEN** the role of a user id that does not exist is set
- **THEN** the response is `404` with `UserNotFound`

### Requirement: Administrator sets a user's password
`POST /api/admin/users/{userId}/password` (admin route) SHALL take `{ newPassword }`
(8–128 characters) and store its argon2id hash for another user, marking the time of the
change so every token of that user stops working. The response is `204`. An administrator
SHALL NOT use it on their own account (they change their own password on the profile), and
the user is not forced to change the password at their next sign-in.

Declared errors: `ValidationFailed` (Invalid, 400) for `newPassword`, `UserNotFound`
(NotFound, 404), `OwnPasswordReset` (Conflict, 409).

#### Scenario: Password set for a user
- **WHEN** an administrator sets a new password for `olena`
- **THEN** the response is `204`, she signs in with the new password, and her tokens issued before it get `401` with `TokenRevoked`

#### Scenario: Own account
- **WHEN** an administrator sets a password for their own user id
- **THEN** the response is `409` with `OwnPasswordReset` and nothing changes

### Requirement: Bootstrap administrator
The server SHALL read `BOOTSTRAP_ADMIN_USERNAME` and `BOOTSTRAP_ADMIN_PASSWORD_HASH` at
start-up. When both are set it SHALL, before serving requests and in one transaction: create
the user if no user has that username (display name = the username, role `Admin`, the
configured hash as the password), or otherwise set the existing user's role to `Admin` and
leave their password, display name and username as they are. The configured value is an
argon2id hash in its encoded form and is stored as is; the server never hashes a plaintext
value from configuration. When only one of the two is set, or the username or the hash is
invalid, the server SHALL refuse to start with a message naming the variable. When neither
is set, nothing is seeded. Registration being closed does not affect it.

#### Scenario: First start creates the administrator
- **GIVEN** registration closed, both variables set and no user with that username
- **WHEN** the server starts
- **THEN** the user exists with the role `Admin` and signs in with the password the hash was made from

#### Scenario: A later start keeps the password
- **GIVEN** the bootstrap user has since changed their password and display name
- **WHEN** the server starts again with the same variables
- **THEN** the new password and display name are kept, and the role is `Admin`

#### Scenario: An existing user becomes administrator
- **GIVEN** a registered user `john` with the role `User`
- **WHEN** the server starts with `BOOTSTRAP_ADMIN_USERNAME=john`
- **THEN** `john` has the role `Admin` and his password is unchanged

#### Scenario: Incomplete configuration
- **WHEN** the server starts with `BOOTSTRAP_ADMIN_USERNAME` set and no hash, or with a hash that is not argon2id
- **THEN** it does not start, and the log names the missing or invalid variable without printing the hash

### Requirement: Profile screen
The web app SHALL provide a profile screen at `/profile` (signed-in users, with or without a
current wallet) per the approved mockups in `design/user-management/`, reached by «Профіль»
in the user menu. It has two forms: profile (username, display name; «Зберегти») and
password (current, new, repeat new; «Змінити пароль»). Field errors appear under their field,
a taken username under the username, a wrong current password under the current password,
and a mismatched repeat under the repeat field without a request. Success is a toast; the
user menu shows the new name at once.

#### Scenario: Profile saved
- **WHEN** the user changes the display name on «Профіль» and saves
- **THEN** a toast confirms it and the user menu shows the new name

#### Scenario: Password changed and still signed in
- **WHEN** the user changes the password with the right current password
- **THEN** a toast confirms it, the form clears and the user stays on the page signed in

#### Scenario: Wrong current password
- **WHEN** the user enters a wrong current password
- **THEN** «Неправильний поточний пароль.» appears under the current password field

#### Scenario: Signed out elsewhere
- **WHEN** another device changed the password and this device makes a request
- **THEN** it lands on the sign-in screen with the page as return target

### Requirement: Users screen in the admin area
The admin area SHALL have «Користувачі» (`/admin/users`) next to the global assets and icons,
per the approved mockups: a list with login, display name, role badge and registration date,
the caller marked «Ви». Each row's menu has «Зробити адміністратором» or «Забрати права
адміністратора» (with a confirmation) and «Задати пароль» (a dialog with new and repeat
password; not offered for the caller's own row). `LastAdmin` is shown as a message in the
confirmation.

#### Scenario: Granting the role from the list
- **WHEN** an administrator chooses «Зробити адміністратором» on `olena`
- **THEN** her row shows the administrator badge

#### Scenario: Revoking the last administrator
- **WHEN** the only administrator confirms «Забрати права адміністратора» on their own row
- **THEN** the dialog says the last administrator cannot lose the role and nothing changes

#### Scenario: Setting a password
- **WHEN** an administrator sets a password for `olena` in the dialog
- **THEN** a toast confirms it and the dialog closes
