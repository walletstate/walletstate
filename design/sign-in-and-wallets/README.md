# Sign-in and wallets

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/Ms73G1wxHDWdpE4qgqSrJX> |
| Approved version | `1795437531-1998`, approved by the owner on 2026-11-23 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-sign-in-and-wallets` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/sign-in.html` | Sign-in, wide, light: username, password, «Запам'ятати мене на 30 днів» |
| `mockup/sign-in-error-phone.html` | Sign-in, phone: wrong credentials above the button, username kept |
| `mockup/register.html` | Registration, wide: taken username, short password and a repeated password that does not match, under their fields |
| `mockup/register-closed-phone.html` | Registration closed, phone |
| `mockup/welcome.html` | First wallet, wide |
| `mockup/welcome-phone-dark.html` | First wallet, phone, dark |
| `mockup/switcher.html` | Shell with the wallet switcher open: three wallets, «Створити гаманець», no join |
| `mockup/create-wallet-dark.html` | Create-wallet dialog, dark, blank-name error |
| `mockup/user-menu-phone.html` | User menu on phone: display name and username, settings, theme, sign out |

## Decisions shown in the mockups

- Sign-in, registration and first wallet are outside the shell: a centred card under the
  brand (`.auth-page`, `.auth-card`).
- Initials of wallets and users: the first two letters of a one-word name, the first
  letters of two words otherwise (wallet chip «Домашній» → ДО); the avatar uses one
  letter for a one-word display name («John» → J).
- «Запам'ятати мене на 30 днів» matches the server's default remember-me lifetime; the
  label follows the configured value.
- Home shows the placeholder section until its feature lands.

## Changed after approval

- 2026-11-24: «Повторіть пароль» added under the password in `mockup/register.html`, at the
  owner's request during code review. The form checks the match and does not send it. The
  Design Artifact has the same change in version `1795527385-b487`.

## Built

- The auth card is in the design system (`components/auth-card.html`), the user-menu
  header in `components/menu.html`.
- The remember-me label is pluralised from the server's lifetime (30 days by default).

## Known gaps

- Static screens: menus and the dialog are drawn open; behaviour is in the spec.
- Loading states (buttons while submitting) are not drawn: the primary button is
  disabled while a request runs, per `patterns/form.html`.

## Edited after approval

`restructure-navigation` (2026-11-26) edited this snapshot without a new artifact version:
«подія» → «операція» in every text, and the sidebar and phone bar of the approved shell
(`design/shell/`, nine destinations). Categories, subjects and assets screens show their own
destination instead of a «Рахунки» tab or Налаштування; the screens themselves are unchanged.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795437531-1998`
(other than the repeated password above, made in both places) change nothing here; a new version becomes the reference only when it is approved and
snapshotted again.
