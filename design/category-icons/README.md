# Іконки категорій

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/75E79ZefZt8Mf4s2qupg1E> — «WalletState — іконки категорій» |
| Approved version | `1795903044-1e54` (version 4), approved by the owner on 2026-11-28 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-category-icons` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Іконки категорій · 114 у 12 групах, світла й темна: the badge sizes (44, 30 and 20 px) with sample badges beside them, then the 114 global category icons grouped into 12 groups, each group with its count and one colour; light half and dark half side by side |
| `mockup/tree.html` | «Категорії» · дерево з іконками · світла: the category tree in two columns, folders with their category icons at 20 px, each category with its sample amount |
| `mockup/picker.html` | Категорія · пікер з глобальними іконками · світла: the «Нова категорія» dialog with the icon picker open over the page, the search filled with «Житло», the «Для категорій» grid of 44 px cells with the selected «оренда» icon, and the «Інші» section with no matches |

## Decisions shown in the mockups

- The category icons are global: 114 icons in one catalogue, shared by every user, with the purpose `Categories`.
- The icons form 12 groups. Each group has one colour, chosen so that white text and glyphs on it reach at least 4.5:1 contrast after rounding to hex:
  - Повсякденні витрати `#827717`
  - Покупки `#ad1457`
  - Житло `#795548`
  - Транспорт і авто `#1565c0`
  - Звʼязок і онлайн-сервіси `#00838f`
  - Здоровʼя і краса `#c62828`
  - Відпочинок і поїздки `#cf4900`
  - Освіта і хобі `#6a1b9a`
  - Фінансові витрати `#455a64`
  - Інвестиції й заощадження `#3949ab`
  - Дохід `#2e7d32`
  - Технічні `#5f6368`
- Each group ends with an «інше» (other) icon, drawn as dots.
- Each icon is a 64×64 round badge, like the asset badges in `design/crypto-assets`.
- Glyphs come from Tabler Icons (MIT, © 2020-2026 Paweł Kuna). The filled variant is used for 68 icons; the other 46 have no filled variant and are drawn as outlines with white 3.6 px strokes. Every glyph is scaled ×1.8 on Tabler's 24-unit grid.
- Each badge is 261–1 118 bytes. All 114 are in one sprite, `mockup/category-icons.svg`, with a `<view id="<group>-<icon>">` per icon (for example `everyday-shopping-cart`); the pages reference `category-icons.svg#<group>-<icon>`.
- Keywords for each icon are its Ukrainian name, its English name and its group's Ukrainian name.
- Sizes: 44 px in the sample row and in the picker grid, 30 px in lists, 20 px in trees.

## Known gaps

- The picker artboard draws an «Інші» heading with «Нічого не знайдено серед інших іконок.» under it; the app hides «Інші» entirely when nothing else matches (`icon-picker.ts`). The app's behaviour stands.
- No phone artboards. The layouts are unchanged; the phone layouts follow the wide ones as in `design/icons`.
- Static screens: the picker is drawn open over its page; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The picker shows the «Для категорій» and «Інші» groups as one picker for global icons; uploading a custom icon is shown as a dashed cell with no upload flow.
- Sample data differs between artboards: names, counts and amounts do not add up across screens.
- The pages read badges from one sprite (`category-icons.svg#<group>-<icon>`); each page sets `object-fit: fill` on those images, because the design system's `.ent-icon` uses `object-fit: contain`, which would scale by the whole sprite's proportions and show neighbouring badges. The app serves each badge as its own SVG and is not affected.
- The artifact's `ws/styles.css` is replaced by `../../styles.css`. The artifact's runtime wrappers (`x-dc`, `helmet`, the `data-props` blocks, the `support.js` line) are removed; their page styles stay inline in each page's `<style>`. The `sc-for` loops are expanded to static markup, and the dark half of the Main artboard is written out in full.
- The `{{theme}}`-style holes of the artboards are filled with the sample values of each artboard.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795903044-1e54` change nothing here; a new version becomes the reference only when it is approved and snapshotted again.
