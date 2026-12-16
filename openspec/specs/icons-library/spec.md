# icons-library Specification

## Purpose

The icon library in the `icons` module: content-addressed pictures (PNG, JPEG, WebP, AVIF, SVG up to 100 KiB) with purposes and keywords, global icons uploaded by administrators and wallet icons uploaded by members, upload with deduplication, editing, listing and serving the bytes safely; the reference check other modules use through `icons.api`; Row-Level Security on `icons`; and the icon picker and the admin «Іконки» page of the web app.

## Requirements

### Requirement: Icon fields and validation
An `Icon` ([domain-model.md](../../../../project/architecture/domain-model.md#icon))
SHALL have `id` (an `IconId`: the lowercase hex SHA-256 of its bytes), `scope` (`Global` |
`Wallet`), `contentType`, `purposes` (a set of `Accounts`, `Categories`, `Assets`, `Subjects`),
`keywords` (an ordered list of words to find it by) and `createdAt`. The API SHALL NOT expose the wallet an icon belongs to. Its bytes are served
apart from these fields (see **Serve icon content**).

An upload body `{ contentType, content, purposes, keywords }` SHALL be validated field by field,
reporting every invalid field at once as `ValidationFailed` (Invalid, 400):

| Field | Rule |
| --- | --- |
| `contentType` | one of `image/png`, `image/jpeg`, `image/webp`, `image/avif`, `image/svg+xml` |
| `content` | valid base64; 1 byte to 100 KiB (102 400 bytes) after decoding; the bytes match `contentType` (PNG, JPEG, WebP and AVIF by their file signature; SVG as UTF-8 XML whose root element is `svg`) |
| `purposes` | at most 4, no repeats; empty is allowed |
| `keywords` | at most 20; each 1–32 characters after trimming; no repeats, compared case-insensitively; empty is allowed |

#### Scenario: Invalid fields are reported together
- **WHEN** a member uploads `{ contentType: "image/gif", content: "not base64!", purposes: ["Accounts", "Accounts"], keywords: ["банк", "Банк"] }`
- **THEN** the response is `400` with `ValidationFailed` naming `contentType`, `content`, `purposes[1]` and `keywords[1]`, and nothing is stored

#### Scenario: Bytes that do not match the declared type
- **WHEN** a member uploads JPEG bytes declared as `image/png`
- **THEN** the response is `400` with `ValidationFailed` naming `content`

#### Scenario: Icon too large
- **WHEN** a member uploads a PNG of 102 401 bytes
- **THEN** the response is `400` with `ValidationFailed` naming `content`

### Requirement: Upload a wallet icon
`POST /api/icons` (wallet route) SHALL store the uploaded bytes as an icon of the current
wallet and return it with `201`. If an icon with the same id is already visible to the
wallet, as one of its own or a global one, nothing SHALL be stored and that icon SHALL be
returned with `200`, its purposes and keywords unchanged. A wallet SHALL hold at most 500 icons of its own.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (400),
`IconLimitReached` (Conflict, 409).

#### Scenario: Member uploads a new icon
- **WHEN** a member of W uploads a PNG with purposes `["Accounts"]`
- **THEN** the response is `201` with `id` equal to the SHA-256 of the decoded bytes, `scope` `Wallet` and purposes `["Accounts"]`, and W's icon list contains it

#### Scenario: Same picture twice
- **GIVEN** W has uploaded picture P with purposes `["Accounts"]`
- **WHEN** a member uploads P again with purposes `["Assets"]` and another content type label that still matches the bytes
- **THEN** the response is `200` with the same icon and purposes `["Accounts"]`, and no second icon is stored

#### Scenario: Picture that is already global
- **GIVEN** a global icon G
- **WHEN** a member of W uploads G's bytes
- **THEN** the response is `200` with G (`scope` `Global`), and W holds no icon of its own for it

#### Scenario: Wallet icon limit
- **GIVEN** W holds 500 icons of its own
- **WHEN** a member uploads a new picture
- **THEN** the response is `409` with `IconLimitReached`

### Requirement: Edit a wallet icon
`PUT /api/icons/{iconId}` (wallet route) SHALL replace `{ purposes, keywords }` of an icon of
the current wallet, validated like an upload, and return it (`200`). The picture and its id
never change. A global icon, an unknown id and another wallet's icon SHALL be `IconNotFound`
(NotFound, 404).

Authorization: any member of the current wallet. Declared errors: `ValidationFailed` (400),
`IconNotFound` (404).

#### Scenario: Member adds keywords to a wallet icon
- **GIVEN** W's icon I with no keywords
- **WHEN** a member puts `{ purposes: ["Accounts"], keywords: ["монобанк", "картка"] }` on I
- **THEN** the response is `200` with those keywords, and W's icon list shows them

#### Scenario: Global icon through the wallet route
- **WHEN** a member puts purposes on a global icon through `/api/icons/{iconId}`
- **THEN** the response is `404` with `IconNotFound`, and the global icon is unchanged

### Requirement: List icons
`GET /api/icons` (wallet route) SHALL return every icon visible to the current wallet: all
global icons, then the wallet's own icons, each group in upload order; a wallet's own copy of a
picture that is also global is listed once, as the global icon. It SHALL never return another
wallet's icons.

Authorization: any member of the current wallet.

#### Scenario: A new wallet sees the global icons
- **GIVEN** two global icons and a new wallet W
- **WHEN** a member of W lists icons
- **THEN** the response is `200` with the two global icons

#### Scenario: Another wallet's icons are not listed
- **GIVEN** wallet X has uploaded icon I
- **WHEN** a member of W lists icons
- **THEN** the list does not contain I

### Requirement: Serve icon content
`GET /api/icons/{iconId}` (wallet route) SHALL return the icon's bytes as the response body
with its `contentType` when the icon is global or belongs to the current wallet. The response
SHALL carry `Cache-Control: private, max-age=31536000, immutable`,
`X-Content-Type-Options: nosniff` and a `Content-Security-Policy` that blocks every resource
and sandboxes the document. An unknown id and another wallet's icon SHALL be the same
`IconNotFound` (NotFound, 404). The web app SHALL show icons only through `<img>` elements.

Authorization: any member of the current wallet. The route works with the session cookie, so
an `<img>` element can load it.

#### Scenario: Member loads an icon
- **GIVEN** W's icon I is a PNG
- **WHEN** a member of W requests `GET /api/icons/{I}`
- **THEN** the response is `200` with `Content-Type: image/png`, the uploaded bytes and the caching and security headers

#### Scenario: SVG is sandboxed
- **GIVEN** a wallet icon that is an SVG with a `<script>` element
- **WHEN** it is shown in the picker and opened directly by its URL
- **THEN** the picker shows the picture without running the script, and the direct response carries the sandboxing `Content-Security-Policy`

#### Scenario: Icon of another wallet
- **GIVEN** wallet X's icon I
- **WHEN** a member of W requests `GET /api/icons/{I}`
- **THEN** the response is `404` with `IconNotFound`

### Requirement: Global icons
Administrators SHALL manage global icons through admin routes:
- `GET /api/admin/icons` lists the global icons in upload order;
- `POST /api/admin/icons` uploads one with the body and rules of a wallet upload, and returns
  `201` when it is new or `200` with the existing global icon;
- `PUT /api/admin/icons/{iconId}` replaces `{ purposes, keywords }` of a global icon (`200`);
- `GET /api/admin/icons/{iconId}` serves a global icon's bytes like **Serve icon content**.

Global icons are never deleted; there are at most 1000. A global icon SHALL be visible to every wallet. An id that is
not a global icon SHALL be `IconNotFound` (404).

Authorization: users with the `Admin` role; others get `403`. Declared errors:
`ValidationFailed` (400), `IconNotFound` (404), `IconLimitReached` (409).

#### Scenario: Administrator uploads a global icon
- **WHEN** an administrator uploads a PNG with purposes `["Assets"]`
- **THEN** the response is `201` with `scope` `Global`, and every wallet's icon list contains it

#### Scenario: Administrator changes purposes
- **GIVEN** a global icon G with purposes `["Assets"]`
- **WHEN** an administrator puts `{ purposes: ["Assets", "Subjects"], keywords: ["біткоїн", "btc"] }` on G
- **THEN** the response is `200` with both purposes and the keywords, and the wallets' lists show them

#### Scenario: Wallet icon through the admin route
- **WHEN** an administrator puts purposes and keywords on a wallet's icon id
- **THEN** the response is `404` with `IconNotFound`

#### Scenario: Member cannot manage global icons
- **WHEN** a member without the `Admin` role posts to `/api/admin/icons`
- **THEN** the response is `403`

### Requirement: Icon references
The `icons` module SHALL publish a lookup that says whether an icon id is visible to a wallet
(global or the wallet's own). Modules that store an `IconId` SHALL accept a new or changed
reference only when it is visible to the current wallet, and SHALL fail otherwise with
`IconNotFound` (NotFound, 404). Icons are never deleted, so a stored reference stays valid.

#### Scenario: Reference to another wallet's icon
- **GIVEN** wallet X's icon I
- **WHEN** a member of W sets I as the icon of one of W's accounts
- **THEN** the response is `404` with `IconNotFound`, and the account is unchanged

### Requirement: Icon isolation in the database
The `icons` table SHALL have Row-Level Security forced. A wallet's transaction SHALL read
only the global rows and its own rows, and SHALL write only its own rows. Global rows SHALL be
written only by a transaction without a wallet. The same id MAY exist once globally and once
per wallet.

#### Scenario: Wallet transaction cannot read another wallet's icons
- **GIVEN** icons of wallets W and X and a global icon
- **WHEN** a query in W's transaction selects every row of `icons`
- **THEN** it returns W's icons and the global icon only

#### Scenario: Wallet transaction cannot write a global icon
- **WHEN** a query in W's transaction inserts an `icons` row with no wallet
- **THEN** the database refuses it

### Requirement: Icon picker
The icon picker (see the mockup snapshot in `design/icons/`) SHALL be opened with the
form's purpose and the current icon. It SHALL show:
- a search field;
- «Без іконки»;
- the visible icons whose purposes include the form's purpose;
- the other visible icons under «Інші»;
- an upload tile that accepts the allowed types.

The search SHALL keep, in both groups, only the icons with a keyword that contains the typed
text, ignoring case; «Без іконки» and the upload tile stay. Each icon's tooltip and accessible
name is its first keyword, or «Іконка» without keywords. An upload from the picker SHALL use
the form's purpose and the keywords typed in the upload step, and the uploaded icon SHALL become
the selection. The selected icon of the current wallet SHALL offer «Редагувати», which edits its
purposes and keywords (see **Edit a wallet icon**); global icons offer no editing. The picker SHALL
load an icon's picture only when its cell comes near the visible part of the list, so that a library of
hundreds of icons does not hold up the form's own requests. The picker SHALL work with the keyboard as a radio group and on wide and phone
layouts. Upload and edit errors SHALL be shown in the picker by code: `ValidationFailed` naming
`content` or `contentType` as «Файл не підходить: PNG, JPEG, WebP, AVIF або SVG до 100 КБ.»,
naming `keywords` as «Ключові слова: до 20, кожне до 32 символів, без повторів.»,
`IconLimitReached` as «У гаманці вже 500 іконок.». The keyword input SHALL refuse a word over 32
characters and a 21st word before anything is sent.

#### Scenario: Matching icons come first
- **GIVEN** icons A (purposes `Categories`) and B (purposes `Assets`)
- **WHEN** a member opens the picker from the category dialog
- **THEN** A is in the first group and B under «Інші»

#### Scenario: Member uploads from the picker
- **WHEN** a member uploads a PNG in the picker opened from the subject dialog
- **THEN** the new icon appears in the first group, selected, with purpose `Subjects`

#### Scenario: Search by keyword
- **GIVEN** icons with keywords `["монобанк", "картка"]`, `["приват"]` and none
- **WHEN** a member types «моно» in the picker's search
- **THEN** only the first icon is shown, with «Без іконки» and the upload tile

#### Scenario: Member edits a wallet icon in the picker
- **WHEN** a member selects a wallet icon in the picker, chooses «Редагувати», adds the keyword «кешбек» and saves
- **THEN** searching «кеш» in the picker finds that icon

#### Scenario: Pictures load as they come into view
- **GIVEN** the seeded library of hundreds of icons
- **WHEN** a member opens the picker from the category dialog
- **THEN** fewer than half of the icons' pictures are requested, and the last icon's picture loads once the member scrolls to it

#### Scenario: Wrong file
- **WHEN** a member picks a 300 KB JPEG in the picker
- **THEN** the picker shows «Файл не підходить: PNG, JPEG, WebP, AVIF або SVG до 100 КБ.» and the selection is unchanged

### Requirement: Global icons admin page
An admin page «Іконки» (`admin/icons`, in the admin navigation) SHALL show the global icons
as a grid with their purposes and keywords, filter them by keyword and by purpose, show the count against the limit, upload a new global icon
with chosen purposes and keywords, and edit an icon's purposes and keywords. It keeps loading, empty and error states and works on wide and phone
layouts.

#### Scenario: Administrator uploads and tags an icon
- **WHEN** an administrator uploads a PNG on «Іконки» with purposes «Активи» and the keyword «біткоїн», then adds «Об'єкти» to it
- **THEN** the grid shows the icon with both purposes, and members find it by «біт» in the picker of the asset and subject forms

### Requirement: Seeded currency icons
Every deployment SHALL have, seeded once by a migration of the `icons` module, one global icon
for each seeded fiat currency (see `wallets-assets`): an SVG of at most 4 KiB in one style — a
round badge tinted by the currency's region with the currency's symbol, or its alphabetic
code where the currency has no distinct short symbol, drawn as paths so it looks the same on
every device. Each SHALL have the purpose `Assets` and the keywords the alphabetic code and
the English ISO name. They are ordinary global icons: listed, served, edited and picked like
any other.

#### Scenario: Currency icons are global icons
- **WHEN** an admin lists `GET /api/admin/icons` on a fresh deployment
- **THEN** the list has the 155 currency icons, each `image/svg+xml` with purpose `Assets`

#### Scenario: Picker finds a currency icon by code
- **WHEN** a member opens the icon picker from a custom asset dialog and types «uah»
- **THEN** the hryvnia icon is shown in the first group

#### Scenario: Currency icon is served like any icon
- **WHEN** a member requests the content of the hryvnia icon
- **THEN** the response is the SVG with the headers of **Serve icon content**

### Requirement: Seeded cryptocurrency icons
Every deployment SHALL have, seeded once by a migration of the `icons` module, one global icon
for each seeded cryptocurrency (see `wallets-assets`), in the style of the seeded currency
icons: an SVG of at most 4 KiB, a round badge in the coin's brand colour darkened until white
reaches at least 4.5:1 contrast on it, with the coin's logo as a white monochrome glyph, or its
ticker where no glyph is available, drawn as paths so it looks the same on every device. Each
SHALL have the purpose `Assets` and the keywords the ticker and the name. They are ordinary
global icons: listed, served, edited and picked like any other, and listed after the currency
icons.

#### Scenario: Cryptocurrency icons are global icons
- **WHEN** an admin lists `GET /api/admin/icons` on a fresh deployment
- **THEN** the list has the 100 cryptocurrency icons after the 155 currency icons, each `image/svg+xml` with purpose `Assets`

#### Scenario: Picker finds a cryptocurrency icon by ticker
- **WHEN** a member opens the icon picker from a custom asset dialog and types «btc»
- **THEN** the Bitcoin icon is shown in the first group

#### Scenario: Cryptocurrency icon is served like any icon
- **WHEN** a member requests the content of the Bitcoin icon
- **THEN** the response is an SVG of at most 4 KiB with the headers of **Serve icon content**

### Requirement: Seeded category icons
Every deployment SHALL have, seeded once by a migration of the `icons` module, a set of global
icons for categories in 12 groups (Повсякденні витрати, Покупки, Житло, Транспорт і авто, Звʼязок
і онлайн-сервіси, Здоровʼя і краса, Відпочинок і поїздки, Освіта і хобі, Фінансові витрати,
Інвестиції й заощадження, Дохід, Технічні), in the style of the seeded asset badges: an SVG of at
most 4 KiB, a round badge in one colour per group (white on it ≥ 4.5:1) with a white glyph, drawn
as paths. Each SHALL have the purpose `Categories` and the keywords its Ukrainian name, its English
name and its group's Ukrainian name (a repeat ignoring case is dropped). They are ordinary global
icons: listed, served, edited and picked like any other, and listed after the asset icons in group
order.

#### Scenario: Category icons are global icons
- **WHEN** an admin lists `GET /api/admin/icons` on a fresh deployment
- **THEN** after the 255 asset icons come the 114 category icons, each `image/svg+xml` with purpose `Categories`

#### Scenario: Picker finds a category icon in Ukrainian and English
- **WHEN** a member opens the icon picker from the category dialog and types «кафе», then «cafe»
- **THEN** both times the café icon is shown in the first group

#### Scenario: A group's icons share one colour
- **WHEN** a member searches the picker for «Житло»
- **THEN** the housing icons are shown, all on the same colour

#### Scenario: Category icon is served like any icon
- **WHEN** a member requests the content of the café icon
- **THEN** the response is an SVG of at most 4 KiB with the headers of **Serve icon content**
