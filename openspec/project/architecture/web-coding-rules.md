# Coding Rules (web)

> **Status: in force.** All web code follows these rules.

How web code is written. The base is the official
[Angular style guide](https://angular.dev/style-guide) and Angular's published best
practices; this document records only what WalletState adds or does differently. A
change that breaks a rule either fixes the code or amends this file first.

## 0. Toolchain

- Angular **22** (latest minor), standalone, zoneless, built with `@angular/build`.
- TypeScript strict (`strict`, `noUncheckedIndexedAccess`), Angular `strictTemplates`,
  `strictStandalone`, `typeCheckHostBindings`.
- Angular CDK for behaviour; no Angular Material.
- Vitest (Angular CLI `unit-test` builder, jsdom) and Playwright.
- `npm run check` = Prettier, ESLint (angular-eslint), type check + build, unit tests,
  and `scripts/check-guards.mjs`, which proves the checks reject violations.

## 1. Structure

```
web/src/app/
  api/generated/      generated client — never edited by hand (§4)
  core/               http, errors, auth, wallet context, theme, formatting
  ui/<component>/     design-system components, one folder each (§3)
  shell/              layout, navigation, wallet switcher, user menu, fallback pages
  features/<feature>/ added by features: routes, pages, components, tests
```

- Folders are feature areas or themes, never code types (no `components/`, `services/`).
- File names follow Angular 20+: `wallet-switcher.ts`, `.html`, `.css`, `.spec.ts`; no
  `.component` suffix; one concept per file.
- A feature imports from `core` and `ui`, never from another feature. Shared needs move
  to `core` or `ui`.
- Feature routes are lazy (`loadChildren` / `loadComponent`) and replace the shell's
  placeholder for their destination.

## 2. Components and state

Adopted as written from Angular: standalone without `standalone: true`; `inject()`;
`input()` / `output()` / `model()` and signal queries; host bindings in the decorator's
`host` object; native control flow; `class` / `style` bindings instead of `ngClass` /
`ngStyle`; `protected` for template-only members; `readonly` for inputs, outputs and
queries; handlers named for the action (`saveWallet()`), not the event; short lifecycle
hooks; `NgOptimizedImage` for static images; `computed()` for derived state and
`set` / `update` only.

WalletState additions:
- OnPush is Angular 22's default; never switch a component to `Eager`.
- State lives in signals. A feature store is an `@Injectable` with signals and methods;
  no NgRx. RxJS only for real streams (debounced input, server events); convert to
  signals with `toSignal()` at the edge.
- A store that loads one value or list of the current wallet, with the states loading, ready and
  failed, extends `WalletData` or `WalletList` (`core/wallet/wallet-data.ts`): they hold the status
  and the failure, and drop the answers for a wallet that was left.
- Boolean inputs use `transform: booleanAttribute` so `<ws-pill dot>` works.
- Selectors use the `ws` prefix (`ws-wallet-switcher`, `[wsButton]`).
- Components whose host carries a block design class are listed in the `:where(…)`
  rule of `src/styles.css`.

## 3. Design system

- Styles come only from `design/` (`src/styles.css` imports `design/styles.css`). Use
  the design classes and tokens; no raw colours, ad-hoc spacing or `!important`.
- A new visual element is added to `design/components/` first, then wrapped in `ui/`.
- `ui/` components render the reference markup and classes of their `design/components/`
  page. Behaviour comes from CDK: `Dialogs` (CDK Dialog), CDK Menu for menus, focus
  trap and live announcer.
- `src/styles.css` holds framework glue only (CDK overlay placement, host display, the
  toast stack), using tokens.
- Charts are `ui/chart` (`ws-bar-chart`, `ws-line-chart`, `ws-ring-chart`, `ws-double-ring`), SVG without a library. They only draw:
  the page gives points and texts and loads the data, so a dashboard card uses them as they are.
  Every chart over time has the same figures as a table and is read by arrow keys. A ring is hidden from screen
  readers: the page lists its slices beside it as text, and focusing a row marks its slice.

### 3a. Page layout

- **Choose a layout by page type.** Every page root is `.page` plus exactly one layout, chosen by
  what the page is, never by the feature:
  - `.page-list` (up to 1440 px) for a page whose main content is a list or tree;
  - `.page-detail` (up to 1180 px) for the page of one item;
  - `.page-form` (up to 760 px) for a page that is mainly a form or settings.

  Dialogs keep their own widths. There is no narrow or wide variant to reach for.
- **Detail pages.** A detail page puts `.detail-aside` (facts and actions) before `.detail-main`
  (register, postings, history) in the DOM. The layout places the aside in the second column from a
  788 px page and keeps it first in one column below that.
- **Lists.**
  - A list on a list page is a `ws-tree`, or a `.card.list` inside a `.list-box`. Rows put their
    parts in the column cells (`.row-main`, `.row-tags`, `.row-amt`, `.row-value`,
    `.row-actions`; tree rows get them from `ws-tree`), so they become tabular once the list is
    880 px wide.
  - Tags in a list row go through `ws-tag-overflow`.
- **Toolbars.**
  - A list page's toolbar has `.toolbar-filters` first and `.toolbar-actions` last.
  - Active filters show in `ws-active-filters` under it, driven by the same URL query as the
    filter.
  - A screen that filters the ledger uses `core/ledger-filter` (model, `LedgerFilterRoute`,
    chips, `ledgerFilterQuery`) and `ui/ledger-filter` (`ws-ledger-filter` panel, sections,
    `ws-filter-sheet`) through `LedgerScreen`; it shows the panel as a column from a 1176 px
    page container on list pages and otherwise behind «Фільтри».
  - The column scrolls on its own (`.has-filter-column`, `wsOwnScroll`) and the list with the page. Such a page calls
    `startAfterChange` (`core/page`), so a changed filter shows its result from the start.
- **Scrolling.** Only `.scroll-area` and regions inside it scroll, never the document. A control with a
  `.visually-hidden` input is positioned, so the input stays at its place in the region that scrolls.

## 4. API access

- The server is called only through `api/generated/` (one service per endpoint tag,
  one method per endpoint). No hand-written request or response types; no direct
  `HttpClient` calls except system endpoints outside the contract (`/version`).
- The client is regenerated by `sbt updateContract`;
  the `codegen` tests fail when it is stale.
- Ids are branded strings (`WalletId`); a string from the router becomes an id in one
  place (the route's input transform), never by casting in templates.
- Money and other decimals are strings end to end; format them with `formatAmount` /
  `<ws-amount>`, never `Number()` for display or arithmetic. The one exception is the position of
  a mark and the round values of an axis in `ui/chart`; amounts beside them stay strings.
- Calls return `ApiCall<T, E>`; `await request(call)` gives one `ApiResult` value
  (`apiResult()` for a stream), or catch `ApiFailure<E>` — `E` is the endpoint's declared
  errors plus the common ones.

## 4a. Session and wallet

- `core/auth/SessionStore` holds the signed-in session (loaded once by `authGuard`);
  `core/wallet/Wallets` holds the user's wallets and the current one. Pages read them,
  never call the auth or wallet endpoints themselves. The wallet list belongs to the user
  it was loaded for and is dropped when another user (or nobody) is signed in; signing
  out goes through `SignInRedirect.signOut()`.
- Routes: `authGuard` (`canMatch`) for anything behind sign-in, `guestGuard` for
  sign-in and registration, `walletGuard` (`canActivate`) on the shell. A feature's
  wallet-scoped data reloads on navigation (the shell re-runs guards when the wallet
  changes).
- After sign-in and after registration, only in-app paths are followed (`safeReturn`), with the fragment kept
  (`/join#CODE`); the links between the two screens carry the `return` target.

## 5. Errors

- Show errors by `error` code through `errorText()`; the texts live in
  `core/errors/messages.ts` as `Record<ErrorCode, string>` (translated like any other
  message), so a new server code without text fails the build.
- Unknown codes and failures without a body show «Щось пішло не так. Спробуйте ще раз.»
  with the request id.
- A 401 anywhere sends the user to sign-in with the return URL (the interceptor does it).
- Failed loads use `<ws-error-state>` with a retry; failed actions use a toast or the
  form's errors, not both.

## 6. Forms

- Signal Forms (`form()` over a model signal, schema validators, `[formField]`), no
  Reactive or template-driven forms. The model is the generated request type, plus
  form-only fields (a repeated password) that are checked in the form and not sent.
- Errors show next to the field after it was touched or the form was submitted
  (`<ws-field [field]>`).
- On submit, an API failure becomes form errors with
  `serverErrors(failure, { codes, fields })`: each `ValidationFailed` violation shows
  under the form field mapped to its request field, with the rule's text (`ruleText`);
  business codes mapped to a field show there; anything else shows above the actions.
- One primary action per form, disabled only while submitting.
- Custom controls implement `FormValueControl` / `FormCheckboxControl`.
- Signal Forms reserves `invalid`, `errors`, `disabled` and the like on bound controls;
  the error look of a design-system input is `[wsInvalid]`.

## 7. Text and i18n

- Every user-visible string is marked for Angular i18n: `i18n` / `i18n-<attr>` in
  templates, `$localize` in code, with a stable custom id (`@@area.key`). Lint reports
  unmarked template text; attribute text (aria-label, title, placeholder) is checked in
  review.
- The code is written in **English** (`sourceLocale: en`); the Ukrainian text of each id is
  in `src/locale/messages.uk.json` (Angular's JSON format, ICU plurals with Ukrainian
  `one/few/many/other`). The image is built for `uk` only, without a URL prefix; `npm start`
  serves `uk`, `npm run start:en` the source text. A message added or changed in the code
  gets its Ukrainian text in the same change: `npm run check` reports missing, stale and
  placeholder-mismatched translations, and the build fails on a missing one.
- Unit tests load the Ukrainian translations and locale (`src/testing/ukrainian.ts`), so
  they assert the text users see.
- Terms and tone follow `design/glossary.md` in both languages.
- Dates, numbers and amounts are formatted for `uk-UA` with the shared formatters.

## 8. Accessibility

- Every action works from the keyboard with a visible focus ring; touch targets are at
  least `--hit-min`.
- Icon-only buttons have a label (`wsIconButton` requires one).
- Dialogs and menus trap focus, close on Escape and return focus to the trigger (CDK).
- Each page has one `h1` (the shell's title, visually hidden on phones).

## 9. Testing

- Vitest component and service tests assert what the user sees and does (roles, text,
  classes from the design system), not internals. Unit tests never need the server.
- Guarantees given by the compiler get type tests (`// @ts-expect-error`), e.g. an
  undeclared error code or a missing message.
- Every UI scenario of a feature spec has a Playwright test in `web/e2e/`, run against
  `docker compose` on the web origin at wide, tablet and phone sizes (`npm run e2e`).
