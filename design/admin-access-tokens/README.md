# Токени адміністрування

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-23 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-admin-mcp` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/create-1280.html` | «Новий токен доступу» as an administrator opens it: «Призначення» with «Гаманець» chosen, the wallet field below it, read-only and 90 days preselected |
| `mockup/create-admin-1280.html` | «Адміністрування» and «Читання і зміни» chosen: no wallet field, the hints about the global data and about every wallet seeing the changes |
| `mockup/secret-1280-dark.html` | The admin token created: the warning, the address `/api/admin/mcp`, the Claude Code command with the server name `walletstate-admin` |
| `mockup/profile-1280.html` | The profile of an administrator (scroll to «Доступ для AI»): an admin token, a wallet token and an expired admin token; the card's text for administrators |
| `mockup/revoke-1280.html` | The confirmation of revoking an admin token |
| `mockup/create-phone-dark.html` | The dialog on the phone, «Адміністрування» and «Лише читання» chosen |

## Decisions shown in the mockups

- The choice is called «Призначення» and stands between «Назва» and the wallet, since it decides whether there is a wallet at all. It is the same segmented control as «Доступ» and «Термін дії». «Гаманець» is preselected.
- Only administrators see the choice. For everyone else the dialog, the list and the texts stay as in [access-tokens](../access-tokens/README.md).
- With «Адміністрування» the hint says what the token sees, that it does not see wallets, and advises connecting it only for such work.
- The hint of «Читання і зміни» says that every wallet will see the changes. The hint of «Лише читання» speaks of the global data.
- In the list «Адміністрування» stands where the wallet's name is; there is no pill or icon of its own.
- For administrators the text of the card is «Кожен діє в одному гаманці або в адмініструванні», on the phone «Кожен токен діє в одному гаманці або в адмініструванні».
- The warning after creation says «Хто має токен, той діє в адмініструванні від вашого імені». The tab «Інші клієнти» shows the same JSON as today with the name `walletstate-admin` and the admin address.
- The revoke confirmation names «доступ до адміністрування» in place of the wallet.

## Known gaps

- Sample data is made up: names, dates and token endings; the token is a sample value, not a secret.
- Not drawn: `AccessTokenAdminRequired`, an error of the form «Створити такий токен може лише адміністратор.»; an administrator without wallets, where the message about creating a wallet is shown for «Гаманець» only.
- Not drawn: the tab «Інші клієнти», the limit of 20 tokens, the empty list, loading and errors, which look as in [access-tokens](../access-tokens/README.md).
- Dialogs are drawn in their open state; switching the choice, focus and copying are described in the spec.
