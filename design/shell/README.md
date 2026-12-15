# App shell

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/UVUKAKFLoAtMKV8ow1VPgG> |
| Approved version | `1795722888-1937`, approved by the owner on 2026-11-26 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Interactive reference | `app.html` (menus, theme choice), `index.html` (three layouts) |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/wide-light.html` | Wide (1280×800), light, wallet switcher open |
| `mockup/wide-dark.html` | Wide, dark, user menu open with theme choice, Рахунки active |
| `mockup/tablet.html` | Tablet (900×700), icon rail |
| `mockup/phone-light.html` | Phone (390×844), light: wallet in the top bar, bottom bar, floating «Нова операція» |
| `mockup/phone-dark.html` | Phone, dark, wallet switcher open |
| `mockup/phone-menu.html` | Phone, light, user menu open listing Категорії, Об'єкти, Активи, Імпорт, Налаштування |

## Known gaps

- Static screens: open, hover and theme states are drawn, not interactive (see `app.html`).
- Layout depends on viewport width (media queries): open a mockup page at its artboard
  width, or use `mockup/index.html`.
- Phone «Нова операція» is a floating button; revisit if it collides with content in
  real screens.

## Found while building the web shell

Fixed in `design/` without changing the approved look:
- the phone page title stays in the page for screen readers (visually hidden, not removed);
- links styled as menu items (`a.menu-item`) are not underlined;
- `.visually-hidden` utility for native inputs behind custom controls.

## Updating

The web follows this snapshot. Edits to the Design Artifact after
`1795722888-1937` change nothing here; a new version becomes the reference only when
it is approved and snapshotted again (update the table above and `mockup/`).
