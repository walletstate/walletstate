# WalletState — design system

The visual language and UI patterns of the WalletState web app. **This folder is the
single source**: the web app imports the tokens from here, and every feature's screens are
designed and approved here. Everything opens from a clone, without a build or an account.

| Path | What |
| --- | --- |
| `styles.css` | Entry point — imports every token file and component style. |
| `tokens/colors.css` | Colour tokens, one `light-dark()` definition each; the theme follows the system until `data-theme` is set. Raw colours live only here. |
| `fonts/`, `tokens/fonts.css` | IBM Plex Sans (UI) and IBM Plex Mono (figures): the font files, with their sources, and their `@font-face` rules. |
| `tokens/typography.css`, `spacing.css`, `layout.css` | Font families and tracking; spacing, radii, shadows; layering, motion, breakpoints, touch target. |
| `tokens/base.css`, `components.css`, `app-shell.css` | Reset and focus ring; component classes; the app shell with its three layouts. |
| `brand/` | The brand mark and the app icon as SVG; `web/public/` icons are generated from them. |
| `components/` | Reference page per component (every variant and state, light and dark) and `amount.js`, the reference amount formatter. Start at `components/index.html`. |
| `shell/` | The app shell: `app.html` (interactive: menus, theme choice) and `index.html` (wide, tablet, phone). |
| `patterns/` | List → detail, forms and API errors, destructive confirmation, errors and states, notifications. `list-detail.html` and `form.html` show the three page layouts (`.page-list`, `.page-detail`, `.page-form`), tabular list rows and the list toolbar. |
| `glossary.md` | Ukrainian terms and copy rules. |
| `<feature>/` | Mockups of each feature (see below). |
| `mockups.md` | **Which mockup is current for each screen.** Later features redrew parts of earlier ones. |

Preview locally (no build): run the `design` configuration from `.claude/launch.json`
(`python3 tools/serve-design.py 8766`) and open <http://localhost:8766/components/index.html>.

## Checks

```bash
node tools/check-contrast.mjs     # WCAG AA for text/icon tokens in both themes; both themes define every token
node tools/check-amount.mjs       # amount formatting rules
node tools/check-design-refs.mjs components patterns   # every page renders both themes and is indexed
node tools/check-mockups.mjs      # every feature mockup is complete and self-contained
node tools/check-design-generators.mjs   # component and pattern pages match tools/design/, and gen_ds.py runs; CI runs it too
```

## In the web app

`web/src/styles.css` imports `styles.css` from here; the Angular components in
`web/src/app/ui/` render the same classes as the reference pages, and
`web/src/app/core/format/amount.ts` is tested against `components/amount-cases.json`,
the cases `tools/check-amount.mjs` also runs. A visual change lands here first, then in
`ui/`.

## Per-feature mockups

1. Start the folder; the pages get the current app shell from `shell/app.html`:

   ```bash
   python3 tools/design/new_mockup.py wallet-budgets "Бюджети" --nav Аналітика --change add-wallet-budgets \
     list-1280="Список" list-empty-1280="Порожній список" list-phone-dark="Список, телефон, темна"
   ```

   One page per screen and per state (empty, error, narrow screen where it differs). The name
   sets the width (`phone`, `tablet` or a number) and `-dark` the theme. Run it again to add
   screens: drawn pages and the README are kept.
2. Draw in the pages with the classes from `components/` and `patterns/` and the terms from
   `glossary.md`. A missing component or token is added to the design system first; styles
   only one page needs stay in its `<style>`. Names and amounts are made up, never real ones.
3. Fill in the README: what each page shows, the decisions, the known gaps. Run
   `node tools/check-mockups.mjs` and open `<feature>/mockup/index.html` on the local preview.
4. The owner approves the pages in the session or in the review of a draft pull request; the
   README's `Status` becomes `Approved by the owner on <date>`. Web work starts after that.
   The feature's specs link the folder, and `mockups.md` gets the screens it adds or redraws.
5. The web follows the approved pages; changing them needs a new approval. The spec wins
   over the mockup.

Screens may be drawn elsewhere first, for example as a Claude artifact, but they are approved
here. The folders made before 2026-12-15 are snapshots of such artifacts: the links in their
READMEs are history, open only to the owner, and nothing depends on them.

## Generators

In `tools/design/` (Python 3.12 or later, no dependencies):

| Script | Writes |
| --- | --- |
| `gen_components.py` | `design/components/*.html` from the component definitions |
| `gen_patterns.py` | `design/patterns/*.html` |
| `new_mockup.py` | a new feature mockup (see above) |
| `gen_ds.py <out>` | the Design System Artifact files under `<out>/project/` (`tokens.json` from `tokens/*.css`, component previews, `bundle.css`, README, glossary) and prints the `files` map for publishing |

After a token or component change, edit `tokens/` and the definitions in `gen_components.py`,
regenerate the pages and run the checks above. Never edit a generated page by hand: the next run
drops the edit. A new colour token also needs a usage text in `USAGE`, and a new component page a
card in `CARD`, both in `gen_ds.py`.

## Design System Artifact (optional)

The owner keeps a Claude artifact generated from this folder, as a default design system for
drawing in Claude: <https://claude.ai/artifact/Xen4vU537wjQGxt2GkvNfH> (private). Nothing needs
it, and a change does not wait for its update. If the two differ, this folder is right.

To update it: commit, run `python3 tools/design/gen_ds.py <scratch dir>`, read the artifact first
(it may hold a newer version saved from its page), publish the changed files from the printed map
to the same URL, then compare its `project/tokens.json` with the generated one.
