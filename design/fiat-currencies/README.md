# Валюти й іконки активів

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/HWzLFeEaFRwbetyPp8JXPs> — «WalletState — валюти й іконки активів» |
| Approved version | `1795883441-87fc` (version 7), approved by the owner on 2026-11-28 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-fiat-currencies` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Значки валют · 155 · світла й темна: the badge sizes (44, 30 and 20 px) with the current ticker chip beside them, then all 155 ISO 4217 currencies grouped by region (Європа, Америка, Азія, Близький Схід і Північна Африка, Африка на південь від Сахари, Океанія), light half and dark half |
| `mockup/tree.html` | «Активи» · іконки й запасний чип · світла: the asset tree under «Валюти» with currency badges (UAH, USD, EUR, PLN, CHF) at 20 px, «Крипта» with BTC still on its ticker chip, and the own assets with their ticker chips |
| `mockup/catalogue.html` | «Додати з каталогу» · валюти з іконками · світла: the catalogue dialog with the type filter on «Фіатна валюта», currency rows with 30 px badges, one already enabled, «Показати ще» |
| `mockup/asset-dialog.html` | Глобальний актив · поле «Іконка» · світла: the global asset dialog with the «Іконка» field showing the UAH badge and its name, the picker hint, and the identifiers |
| `mockup/admin.html` | Адміністрування · глобальні активи з іконками · світла: the global asset list with 30 px badges, archived VED shown muted, «Показати ще» |

## Decisions shown in the mockups

- Each currency has a round badge tinted by its region: Europe `#305eb7`, Americas `#a83634`, Asia `#7241a0`, Middle East and North Africa `#845011`, Sub-Saharan Africa `#246e3a`, Oceania `#006a7d`. The white glyphs reach at least 6:1 contrast on their region colour.
- The glyph is the currency symbol when it is at most two characters, drawable and unique, with the English symbol first, so `$` is USD and `¥` is JPY. Otherwise the glyph is the ISO code.
- Badges are SVG, 64×64, with the glyphs as paths from Noto Sans Bold (SIL Open Font License); 198–1 937 bytes each. All 155 are in one sprite, `mockup/currency-badges.svg`, with a `<view id="<CODE>">` per currency; the pages reference `currency-badges.svg#<CODE>`.
- Display order: the wallet's own asset icon, then the asset icon from the catalogue, then the ticker chip as the fallback.
- Sizes: 20 px in trees, 30 px in lists and the catalogue, 28 px in the icon field of the asset dialog.
- On global assets the admin picks only global icons. The wallet's own icons do not appear there.

## Known gaps

- The pages read badges from one sprite (`currency-badges.svg#<CODE>`); each page sets `object-fit: fill` on those images, because the design system's `.ent-icon` uses `object-fit: contain`, which would scale by the whole sprite's proportions and show neighbouring badges. The app serves each badge as its own SVG and is not affected.
- No phone artboards. The layouts are unchanged; only the row marker changes, and the phone layouts follow the wide ones as in `design/icons`.
- The custom asset dialog's «Іконка» is the same field as the global one. A wallet's own asset offers wallet and global icons; a global asset offers global icons only.
- The artboard «Глобальний актив · поле «Іконка»» is titled «Свій актив · поле «Іконка»» on the canvas; the snapshot uses the title of the content, which is the global dialog.
- The caption in the Main artboard gives the badge size as «208–2 021 байт». The sprite holds 198–1 937 bytes per badge (measured on the sprite, `<view>` element excluded), which is the figure used above.
- Sample data differs between artboards: names, counts and amounts do not add up across screens.
- Static screens: dialogs and the picker are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The artifact's `ws/styles.css` is replaced by `../../styles.css`. The artifact's runtime wrappers (`x-dc`, `helmet`, the data-props blocks) are removed; their page styles stay inline in each page's `<style>`.
- The `{{theme}}` holes of the artboards are set to `light`. The dark half of the Main artboard is written out in full.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795883441-87fc` change nothing here; a new version becomes the reference only when it is approved and snapshotted again.
