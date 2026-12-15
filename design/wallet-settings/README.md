# Налаштування гаманця

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/MSWbmKYg2proo32CJEMBCc> — «WalletState — налаштування гаманця» |
| Approved version | `1796564382-f90e`, approved by the owner on 2026-12-06 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/simplify-zones` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/settings-zone-picker.html` | Налаштування · 1280 · вибір часового поясу: the settings page with one form card «Гаманець» («Назва», «Часовий пояс», «Валюта звітності», «Зберегти»); the time zone button is open with its popover: a search field («euro») and the list of zones with their offsets, the current one selected |
| `mockup/settings-confirm-dark.html` | Налаштування · 1280 · підтвердження зміни поясу · темна: the same page in dark with Europe/Lisbon chosen; the alert dialog «Змінити часовий пояс на Europe/Lisbon?» with «Скасувати» and «Змінити пояс» over a scrim |
| `mockup/settings-phone-dark.html` | Налаштування · телефон · темна (390×844): the wallet form filling the width with large controls (44 px fields, full-width «Зберегти», disabled until something changes) |

## Decisions shown in the mockups

- One form card «Гаманець» holds «Назва», «Часовий пояс» and «Валюта звітності», with one «Зберегти» button.
- «Зберегти» is enabled only when something has changed; on the phone it is disabled in the picture (nothing changed).
- The time zone is a select-like button showing `zone · UTC±hh:mm`. It opens a popover with a search field and a list of zones with their offsets; the current zone is selected.
- Saving a different zone asks first in an alert dialog: «Змінити часовий пояс на …?» with the old and new zone and offsets, and the note that recorded operations stay but entries near midnight may move to another day. The actions are «Скасувати» and «Змінити пояс».
- The reporting currency («Валюта звітності») moves here from «Активи».
- On the phone the form fills the width, with large controls.

## Known gaps

- Mockup-local classes not in `design/tokens/`: `.st-form`, `.st-actions`, `.zone-btn`, `.zone-off`, `.zone-pop`, `.zone-list`, `.zone-opt`. They live in each page's `<style>`, not in `design/tokens/components.css`.
- Static screens: the zone popover is drawn open and the dialog is drawn over the page; opening and closing, focus, keyboard navigation in the list and the search filter are described in the spec, not shown.
- The search field shows the sample text «euro»; the list is not filtered by a script.
- Sample data is illustrative: the wallet name «Домашній» and the zone choices are drawn per artboard and do not change between screens.
- The phone «Валюта звітності» select shows only «Не вибрано»; the wide layout shows «UAH · Гривня».
- The artifact's bundle stylesheet (`ds/walletstate/bundle.css`) is replaced by `../../styles.css`. The artifact's `support.js`, the DC runtime and the `<helmet>` blocks are dropped; the helmet styles are copied into each page's `<style>`.
- Links are placeholders (`href="#"`).
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1796564382-f90e` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
