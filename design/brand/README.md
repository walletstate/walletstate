# Brand mark

A folded W whose last face rises: the state of a wallet changes over time. Light and dark faces stand
for the debit and the credit of one entry. The owner approved it on 2026-12-13
(<https://claude.ai/artifact/AqvVFQgcbMbtq9MN5veLng>).

| File | Use |
| --- | --- |
| `mark.svg` | The mark in `currentColor` on an 18×18 grid. The shell draws it at 18 px inside `.brand-mark`, where the folds land on whole pixels. |
| `mark-mono.svg` | One colour: slits between the faces instead of the second tone. |
| `app-icon.svg` | Rounded tile with transparent corners, for icons that nobody masks. |
| `app-icon-full.svg` | The same tile to the edges, for the apple-touch icon and Android masks. The mark stays inside the safe circle (80 % of the width). |
| `favicon.svg` | Own 16×16 version with a larger mark; the folds land on whole pixels at 16 and 32 px. |

Icon files cannot read the tokens, so they carry the light theme's accent as sRGB: `--accent` is
`#3c6ad3`, `--accent-2` is `#2956c4`. If those tokens change, change these files too.

`mark.svg` is repeated inline where the page must colour it: `web/src/app/ui/brand/brand.ts` and
`shell/app.html`. The icons in `web/public/` are generated from this folder; after changing
a file here run `npm run icons` in `web/` and commit the result.
