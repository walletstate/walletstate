# Fonts

The webfonts of the app, declared in `../tokens/fonts.css` and served by the app itself. Both families are under the
SIL Open Font License 1.1 (`THIRD_PARTY_NOTICES.md`). The files are copied unchanged from npm packages:

| Files | Package | What |
| --- | --- | --- |
| `ibm-plex-sans-<range>-wght-normal.woff2` | `@fontsource-variable/ibm-plex-sans` 5.3.1 | IBM Plex Sans, variable, all weights in one file |
| `ibm-plex-mono-<range>-<weight>-normal.woff2` | `@fontsource/ibm-plex-mono` 5.3.1 | IBM Plex Mono, a file per weight |
| `IBMPlexSans-<weight>-Pi.woff2` | `@ibm/plex-sans` 2.0.0 | Symbols the files above lack: arrows, ≈, ≤, ≥, ✓ |
| `IBMPlexMono-<weight>-Pi.woff2` | `@ibm/plex-mono` 2.5.0 | The same for IBM Plex Mono |

- Ranges: `latin`, `latin-ext` (₴ and the other currency signs, Polish and other European letters), `cyrillic`
  (Ukrainian with ґ). A character outside them is drawn in the system font.
- Weights: 400, 500, 600, 700. Another weight needs its own faces in `fonts.css` and, for IBM Plex Mono, its own files.
- Do not cut or convert the files: the licence reserves the name «Plex» for unmodified versions.
- To update, copy the files of a newer package version, take the ranges from its `unicode.json` and change the table.
