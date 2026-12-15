# Активи

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/A5z1uFk74NBrgLPmvAhfhc> |
| Approved version | `1795551091-6a55`, approved by the owner on 2026-11-24 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-assets` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/catalogue.html` | Catalogue, wide, light: search, «Усі / Глобальні / Свої», «Показати архівні», type pills, global and own rows, «Показати ще» |
| `mockup/catalogue-phone.html` | Catalogue, phone, light: search «us», type pills with two pressed, «Додати актив» under the list |
| `mockup/catalogue-states.html` | Catalogue states, wide: loading skeleton, nothing found for the query «полтава» with «Скинути фільтри», load error with request id |
| `mockup/asset-custom.html` | Own asset details, wide: «Редагувати», «Архівувати», the fields, identifiers, a note on wallet scope and archiving |
| `mockup/asset-global-phone-dark.html` | Global asset details, phone, dark: read-only fields, «Глобальний», «Керувати в адмініструванні» |
| `mockup/asset-dialog.html` | New asset dialog, wide, light: blank name and precision 19 errors under their fields, identifier row |
| `mockup/settings-admin-menu.html` | Settings, wide, light: the user menu open for an admin («Адміністрування»), «Активи» under Settings |
| `mockup/catalogue-empty-phone.html` | Catalogue empty, phone: «Активів ще немає», «Додати актив» |
| `mockup/admin-assets.html` | Administration → global assets, wide: own layout without the wallet switcher and «До гаманця» in the top bar; archived shown by default, «Відновити» on the archived row |
| `mockup/admin-dialog-dark.html` | Global asset dialog, wide, dark: taken identifier (`iso4217=UAH`) error under the identifier row |
| `mockup/admin-empty-phone.html` | Administration empty, phone: «Глобальних активів ще немає» |

## Decisions shown in the mockups

- The catalogue lives under Settings → «Активи»; the phone catalogue has no wallet switcher in
  its top bar, the back link goes to Settings.
- Global assets are read-only in the catalogue for everyone, admins included: the asset detail
  shows the fields without actions and, for an admin, «Керувати в адмініструванні» links to the
  administration section. The link is not drawn for members.
- Scope is marked on each row: «Глобальний» or «Свій» (`.pill`, `.pill-accent` for own). The
  scope switch is «Усі / Глобальні / Свої».
- «Показати ще» loads the next page of the list.
- Asset detail is a page, not a dialog: list → details, with «Назад» («‹ Активи») in the top bar.
  Editing an own asset opens the dialog; see the gaps below.
- Type filters are pill buttons with `aria-pressed`; several can be pressed on phone.
- The administration section has its own layout: its side bar starts with «До гаманця» and
  the section label «Адміністрування», with no wallet switcher. Archived assets are shown by
  default there (the «Показати архівні» switch is on), and an archived row offers «Відновити».
- Taken identifier error sits under the identifier row (not under the whole form), because
  the conflict is with a particular key and value.
- Precision is 0–18 decimal places; the error reads «Від 0 до 18 знаків».

## Built

- The type filters are the design system's filter pill (`button.pill.pill-filter` with
  `aria-pressed`, `components/chip-pill.html`); the mockups draw them as `.pill` /
  `.pill-accent` buttons.
- «Додати актив» and «Додати глобальний актив» sit in the page toolbar at every width (not
  under the list on phone, not in the top bar) and are hidden while the empty state shows
  its own button.
- Back is «‹ Активи» (the «‹ Налаштування» of the approved version is gone with the move) above the page title on wide and a back arrow on
  phone, from the route (`core/page/page-title.ts`).
- The crypto chip uses the chip's warning tone, own assets the accent tone (the mockups use
  `--crypto` for crypto).
- «Відновити» for an archived own asset is on its detail page, not on the catalogue row.
- Both list pages label the search «Пошук активів».
- The catalogue's layout classes (toolbar, search box, detail grid, form grid, key–value
  rows, archived row) are in the design system: `components/catalogue-parts.html`.

## Known gaps

- Static screens: menus and dialogs are drawn open; the switches, filters and scope are drawn
  in one state each. Behaviour is in the spec.
- The edit dialog for an existing asset is the same dialog as «Новий актив», titled
  «Редагування активу»; it is not drawn separately.
- The restore action («Відновити») on an archived custom asset in the catalogue is not drawn; it
  mirrors the administration page's «Відновити».
- The loading state is drawn as a skeleton only; the buttons while a request runs are not drawn.
- Layout depends on viewport width (media queries): open a mockup page at its artboard
  width, or use `mockup/index.html`.

## Edited after approval

`restructure-navigation` (2026-11-26) edited this snapshot without a new artifact version:
«подія» → «операція» in every text, and the sidebar and phone bar of the approved shell
(`design/shell/`, nine destinations). Categories, subjects and assets screens show their own
destination instead of a «Рахунки» tab or Налаштування; the screens themselves are unchanged.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795551091-6a55` change
nothing here; a new version becomes the reference only when it is approved and snapshotted
again.
