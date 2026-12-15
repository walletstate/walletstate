# Користувачі

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/ULHtxityoRS17FSMZxqfvz> — «WalletState — користувачі» |
| Approved version | `1796456210-161a`, approved by the owner on 2026-12-05 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-users-user-management` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/profile.html` | Профіль · світла: the user menu open with «Профіль» above «Налаштування»; the profile card (name, username with «Це ім'я користувача вже зайняте.») and the password card (current password error, new password hint, repeated password mismatch, the note that other devices sign out) |
| `mockup/admin-users.html` | Адміністрування · користувачі · світла: the admin sidebar with «Користувачі»; the list of accounts with initials, name, login, role chip or text, date «з dd.mm.yyyy», «Ви» on the own row; the open row menu with «Зробити адміністратором» and «Задати пароль» |
| `mockup/dialogs-dark.html` | Діалоги ролі й пароля · темна: three dialogs side by side — revoke admin confirmation, the LastAdmin message with only «Закрити», and set-password with new and repeated password and the sign-out note |
| `mockup/profile-phone-dark.html` | Профіль · телефон · темна (390×844): the profile and password cards stacked, full-width buttons, the success toast «Пароль змінено. На інших пристроях потрібно увійти знову.» |

## Decisions shown in the mockups

- The user menu lists «Профіль» above «Налаштування»; «Адміністрування» appears only for admins.
- The profile is two cards, «Профіль» (name, username) and «Пароль» (current, new, repeated). Each card has its own save button.
- Field errors sit under their fields: a taken username, a wrong current password, a repeated password that does not match. The repeat mismatch is checked in the form, without a request.
- Success is a toast: «Профіль збережено» on the wide layout and «Пароль змінено. На інших пристроях потрібно увійти знову.» on the phone.
- The password note says that other devices sign out and this one stays signed in.
- The admin area has a «Користувачі» item in its sidebar.
- A row shows initials, name, login, the role as an accent chip «Адміністратор» or as plain text «Користувач», the date «з dd.mm.yyyy», and «Ви» beside the own name. The own row has no «Задати пароль» item; the page note sends the owner to the profile.
- The row menu offers «Зробити адміністратором» for a user (applied at once, no dialog) and «Забрати права адміністратора» for an admin (confirmation with a `btn-danger` button «Забрати права»). «Задати пароль» is on every row except the own one.
- The last-admin case shows inside the confirmation as an alert: «Ви — останній адміністратор. Спершу надайте цю роль комусь іншому.» The dialog has only «Закрити»; the role does not change.
- The set-password dialog has a new password and a repeat, and the note that the user signs out of all devices and must be given the password separately.
- After saving, the toast reads «Пароль для olena задано». This toast is described in the caption of `dialogs-dark.html` in the artifact; it is not drawn as a page here.

## Known gaps

- Not drawn: the loading and error states of the users list. They follow `design/patterns` (`errors-states.html`).
- Not drawn: the row menu on an admin row (it shows «Забрати права адміністратора» and «Задати пароль», as described above).
- The «Пароль для olena задано» toast is only named in a caption, not drawn on a page.
- Static screens: menus and dialogs are drawn open over their pages; focus, keyboard and the move from the open menu to the dialog are not shown. Behaviour is in the spec.
- Sample data differs between artboards: names, dates and logins are drawn independently and do not add up across screens.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.
- The artifact's stylesheet upload is replaced by `../../styles.css`, and its Google Fonts link is not copied; the fonts come from `design/tokens/fonts.css`.
- The classes `.u-av`, `.u-date`, `.u-role`, `.pf-grid`, `.pf-actions`, `.dl-col` and `.dl-cap` are page-specific and live in each page's `<style>`, not in `design/tokens/components.css`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1796456210-161a` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
