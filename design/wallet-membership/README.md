# Спільний доступ

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/LmwdXh7rH2t4RmqjVqL3Ku> — «WalletState — спільний доступ» |
| Approved version | `1797110993-6129`, approved by the owner on 2026-12-12 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-wallets-membership` |

## The change

Any member of a wallet sees a «Спільний доступ» card in the settings and can invite another person. The invitation
is a one-time code (shown once, in groups of four) and a link. The invited person joins by opening the link or
entering the code under «Приєднатися за кодом» in the wallet switcher or on the first-wallet screen. Joining makes
the person a full member: they see and edit everything in the wallet. The owner keeps the rename right: «Назва» is
read-only for a member who is not the Owner.

## Screens

| File | Artboard |
| --- | --- |
| `mockup/settings-owner.html` | Налаштування · власник · 1280: the settings page for the Owner; the «Гаманець» card with «Назва» (editable) and «Спільний доступ» with «Запросити» |
| `mockup/invite-dark.html` | Запрошення створено · темна · 1280: the settings page after an invitation is created; a dialog shows the code in groups of four, «Скопіювати посилання» as the primary action, with the note that the code is not shown again |
| `mockup/invite-phone-dark.html` | Запрошення · телефон · темна (390×1030): the same invitation dialog on the phone; the actions are stacked full width |
| `mockup/settings-member-phone.html` | Налаштування · учасник · телефон (390×1030): a member's settings; «Назва» is read-only with a hint that only the Owner can rename; «Спільний доступ» is shown with the invite action |
| `mockup/join.html` | Приєднання за посиланням · 1280: opening an invitation link fills the code field; the user confirms with «Приєднатися» |
| `mockup/join-expired-phone-dark.html` | Термін коду минув · телефон · темна (390×760): the code has expired; the error is shown under the field |
| `mockup/join-member-phone.html` | Уже учасник · телефон (390×760): the person already belongs to this wallet; the primary action is «Відкрити гаманець» |
| `mockup/switcher.html` | Перемикач гаманців · 1280: the wallet switcher menu with «Створити гаманець» followed by «Приєднатися за кодом» |
| `mockup/welcome.html` | Перший гаманець · 1280: the first-wallet screen; a link to joining with a code is placed below the card |

## Decisions shown in the mockups

- Any member sees «Спільний доступ» and can invite; the invite action is not limited to the Owner.
- The warning that the invited person sees and edits everything is on the card, before the code exists.
- The code is shown once, in groups of four.
- «Скопіювати посилання» is the primary action of the invitation dialog.
- On the phone the actions are stacked full width.
- «Назва» is read-only with a hint for a member who is not the Owner.
- Opening a link only fills the field; the user confirms joining.
- The wallet's name is not shown before joining.
- An expired code is an error under the field.
- For somebody who already belongs to the wallet, the primary action becomes «Відкрити гаманець».
- The switcher has «Приєднатися за кодом» after «Створити гаманець».
- The first-wallet screen links to joining below the card.

## Known gaps

- Mockup-local classes not in `design/tokens/`: `.share-row`, `.invite-code`, `.code-input`, `.input[readonly]`, and
  `.zone-btn` with `.zone-off` (copied from the settings page). They live in each page's `<style>`; the build moves the
  share and code classes into `design/tokens/components.css`.
- Static screens: the invitation dialog is drawn open over the settings page; focus handling, copying the link, the
  code entry and the confirmation are described in the spec, not shown.
- Not drawn: the used, unknown and malformed code errors. They use the same place as the expired-code error
  (under the field).
- Not drawn: loading states.
- Sample data is illustrative (wallet names, the code and the member names are drawn per artboard).
- Links are placeholders (`href="#"`).
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1797110993-6129` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
