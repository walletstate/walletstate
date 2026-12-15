# Доступ для AI

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-14 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Drawn in | Design Artifact <https://claude.ai/artifact/P8LGqZfUwWUWoMHqCeeY8j> «WalletState — доступ для AI», version `1797281514-5551`, saved here by the snapshotter |
| Change | `openspec/changes/add-mcp-server` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/profile-1280.html` | Профіль · доступ для AI · світла: the profile page with the cards «Профіль» and «Пароль» and the third card «Доступ для AI» with three tokens: «Читання і зміни», «Лише читання», and an expired one with «Протермінований» |
| `mockup/create-1280.html` | Створити токен · світла: the dialog «Новий токен доступу» with name, wallet, access (read-only selected), expiry (90 days selected) and the hint with the expiry date |
| `mockup/secret-1280-dark.html` | Токен створено · темна: the token shown once with a warning, copy buttons for the token and the endpoint URL, tabs «Claude Code» (the `claude mcp add` command) and «Інші клієнти» |
| `mockup/revoke-and-limit-1280-dark.html` | Відкликати й ліміт · темна: the revoke confirmation with a danger button, and the create dialog with the `AccessTokenLimitReached` alert and only «Закрити»; beside them the «Інші клієнти» JSON configuration |
| `mockup/empty-1280.html` | Порожній стан · світла: the «Доступ для AI» card without tokens; it explains what a token is for and offers «Створити токен» |
| `mockup/profile-phone-dark.html` | Телефон · темна (390×844): the «Доступ для AI» card on the phone; «Відкликати» sits under each row and «Створити токен» is full width |

## Decisions shown in the mockups

- «Доступ для AI» is the third card of the profile, below «Профіль» and «Пароль». The profile keeps `.page-form` (up to 760 px), a deviation from the 640 px artboard decided by the owner on 2026-12-15.
- A token row shows the name, the access pill («Читання і зміни» as accent, «Лише читання» as neutral), the «Протермінований» pill (neg) when the token has expired, the wallet, the token prefix `wsat_…` with its last 4 characters, and the dates: created, last used («Не використовувався» when unused) and expiry («Діє до», «Діяв до» for an expired token, «Без терміну» when there is none). The row has «Відкликати».
- The create dialog «Новий токен доступу» defaults to «Лише читання» and 90 days. The hint under the expiry names the date, «Діятиме до 14.03.2027». Read-only access is explained in the hint under «Доступ».
- The secret is shown once in «Токен створено». A warning says the token cannot be seen after the dialog closes. The token and the endpoint URL each have a copy button.
- The dialog has two tabs. «Claude Code» shows the `claude mcp add --transport http … --header "Authorization: Bearer …"` command with its copy button. «Інші клієнти» shows a JSON `mcpServers` configuration with `type` http, `url` and `headers`.
- Revoke is a confirmation «Відкликати токен «Claude Code»?» with a `btn-danger` button «Відкликати». The token is removed at once and the toast «Токен відкликано» confirms it. The dialog says the revoke cannot be undone.
- At the token limit, `AccessTokenLimitReached` is an alert inside the create dialog, «У вас уже 20 токенів — це максимум.» The dialog has only «Закрити»; the fields keep their values.
- The empty state explains what a token is for: an assistant such as Claude Code or Claude Desktop works with one wallet through MCP, and the token can be revoked at any time.
- On the phone the row's «Відкликати» sits under the row's details, and «Створити токен» is full width under the card.

## Known gaps

- Sample data is illustrative (names, token prefixes, dates, wallet names). The token in «Токен створено» is a sample value, not a real secret. The JSON configuration shows the token shortened.
- Not drawn: the loading state of the token list and the error states of creating or revoking a token (other than the limit). They use the shared States components.
- Not drawn: the «Токен відкликано» toast on its own; it is only named in the caption and the decisions above.
- Static screens: dialogs and tabs are drawn in their open state; focus, keyboard, copy feedback and the switch between tabs are not shown. Behaviour is in the spec.
- Links and buttons are placeholders; the copy buttons do nothing.
- The code snippet block (`.snip`) and the copy field (input with a «Копіювати» button, `.copy`) are new components. They are used here from each page's `<style>`; they are not yet in `design/components`.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.
- The artifact's bundled stylesheet is replaced by `../../styles.css`; its Google Fonts link is not copied (the fonts come from `design/tokens/fonts.css`). The artifact's `support.js`, the DC runtime and the artboard scripts are dropped; each page contains only the artboard markup and its page-specific `<style>`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1797281514-5551` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
