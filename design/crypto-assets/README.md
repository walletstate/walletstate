# Криптоактиви

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/9Nai411TFNA1CVSNJUu6bR> — «WalletState — криптоактиви» |
| Approved version | `1795887829-e731` (version 6), approved by the owner on 2026-11-28 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-crypto-assets` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Значки криптовалют · 100, світла й темна: the badge sizes (44, 30 and 20 px) with the current ticker chip beside them, then the 100 largest cryptocurrencies grouped by whether a logo glyph exists (63 with a logo, 37 with a ticker badge), light half and dark half; the fiat UAH is shown last for comparison |
| `mockup/catalogue.html` | «Додати з каталогу» · криптовалюти: the catalogue dialog with the type filter on «Криптовалюта», crypto rows with 30 px badges, one already enabled, «Показати ще» |
| `mockup/tree.html` | «Активи» · крипта поруч із валютами: the asset tree with «Валюти» (UAH, USD, EUR badges from the fiat sprite) and «Крипта» (BTC, ETH, USDT, SOL, KAS, PEPE) at 20 px, and the own assets with their ticker chips |

## Decisions shown in the mockups

- Each cryptocurrency has a 64×64 round badge in its brand colour. The colour is darkened until white text on it reaches at least 4.5:1 contrast; lightness is kept at 26 % or more, so near-black brands still show on the dark theme.
- Where the coin has a known logo, the badge shows the white monochrome logo glyph at 36 px (web3icons, MIT, © 2024 0xa3k5; cryptocurrency-icons, CC0) for 63 coins. Logos are trademarks of their projects and are used only to identify the coins.
- Otherwise the badge shows the ticker in Noto Sans Bold at 22 px, narrowed to 46 px for the longer tickers (Noto Sans SC Bold for 币安人生; SIL Open Font License 1.1), for 37 coins.
- Coins without a known brand colour use the design system's `--crypto` hue. The Arbitrum blue is set by hand.
- Badges are SVG, 233–3 478 bytes each, all 100 in one sprite, `mockup/crypto-badges.svg`, with a `<view id="<KEY>">` per coin (KEY is the ticker, or `bianrensheng` for 币安人生); the pages reference `crypto-badges.svg#<KEY>`. UAH, USD and EUR are referenced from `../../fiat-currencies/mockup/currency-badges.svg`.
- Display order: the wallet's own asset icon, then the asset icon from the catalogue, then the ticker chip as the fallback (unchanged).
- Sizes: 44 px in the sample row, 30 px in lists and the catalogue, 20 px in trees.

## Known gaps

- After approval, six tints moved by one rounding step so white reaches 4.5:1 after rounding to hex (AVAX, TAO, PAXG, PEPE, ARB, KAS); `mockup/crypto-badges.svg` holds the seeded bytes, the artifact the approved ones.
- The pages read badges from one sprite (`crypto-badges.svg#<KEY>`); each page sets `object-fit: fill` on those images, because the design system's `.ent-icon` uses `object-fit: contain`, which would scale by the whole sprite's proportions and show neighbouring badges. The app serves each badge as its own SVG and is not affected.
- No phone artboards. The layouts are unchanged; the phone layouts follow the wide ones as in `design/icons`.
- The 37 ticker badges share one tint, so they are told apart by the ticker only.
- Static screens: the catalogue dialog is drawn open over its page; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- Sample data differs between artboards: names, counts and amounts do not add up across screens.
- The artifact's `ws/styles.css` is replaced by `../../styles.css`. The artifact's runtime wrappers (`x-dc`, `helmet`, the `data-props` blocks) are removed; their page styles stay inline in each page's `<style>`.
- The `{{theme}}` holes of the artboards are set to `light`. The dark half of the Main artboard is written out in full.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795887829-e731` change nothing here; a new version becomes the reference only when it is approved and snapshotted again.
