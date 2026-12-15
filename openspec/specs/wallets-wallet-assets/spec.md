# wallets-wallet-assets Specification

## Purpose

TBD - created by archiving change add-wallet-assets. Update Purpose after archive.

## Requirements

### Requirement: Wallet asset fields
A `WalletAsset` ([domain-model.md](../../../../project/architecture/domain-model.md#walletasset))
SHALL be identified by its wallet and asset and have `asset` (the full catalogue `Asset`,
retired or not), `folder` (a `FolderId` of kind `Assets` or null for the top level), `idx`
(its position among the wallet assets of that folder, `0` first, kept by the server as
`0..n-1`), `displayName` (optional), `icon` (an optional `IconId` from `icons.api`) and
`isActive` (false when disabled). The API SHALL NOT expose the wallet. Bodies SHALL be
validated field by field, reporting every invalid field at once:

| Field | Rule |
| --- | --- |
| `displayName` | absent or 1–64 characters after trimming; not unique |
| `icon` | absent or 64 lowercase hex characters; an icon visible to the current wallet (`IconNotFound`, NotFound, 404; see `icons-library`) |
| `index` (move) | 0 or more; past the end places the asset last |
| count | at most 500 wallet assets per wallet, disabled ones included |

Declared errors of update and move: `ValidationFailed` (Invalid, 400) naming
`displayName`, `icon` or `index`; update also `IconNotFound` (NotFound, 404).

#### Scenario: Invalid fields are reported together
- **WHEN** a member updates a wallet asset with a 65-character display name and the icon `abc`
- **THEN** the response is `400` with `ValidationFailed` naming `displayName` and `icon`, and nothing changes

#### Scenario: Display name is trimmed
- **WHEN** a member sets the display name «  Гривня  »
- **THEN** the wallet asset's display name is «Гривня»

#### Scenario: Unknown icon is rejected
- **WHEN** a member updates a wallet asset with a well-formed icon id that no visible icon has
- **THEN** the response is `404` with `IconNotFound`, and nothing changes

### Requirement: List wallet assets
`GET /api/wallet-assets` (wallet route) SHALL return every wallet asset of the current
wallet, enabled and disabled, each with its catalogue asset, as a flat list ordered by
folder and then `idx`. The list is not paged: it is bounded by the wallet asset limit, and
the client builds the tree from `folder` together with `listFolders?kind=Assets`.

Authorization: any member of the current wallet. Declared errors: none.

#### Scenario: Only the wallet's assets are listed
- **GIVEN** wallet W has enabled UAH and USD and disabled BTC, and wallet X has enabled EUR
- **WHEN** a member of W lists wallet assets
- **THEN** the response holds UAH, USD and BTC (BTC with `isActive` false) with their assets, and nothing from X

#### Scenario: A retired global asset stays listed
- **GIVEN** W has enabled UAH and an admin retires the global asset UAH
- **WHEN** a member of W lists wallet assets
- **THEN** UAH is listed with `isActive` true and its asset's `isActive` false

### Requirement: Enable an asset
`POST /api/wallet-assets` (wallet route) SHALL take `{ asset }` and enable that asset in the
current wallet: a new wallet asset is placed last at the top level with no display name and
no icon; a disabled one becomes active again with its folder, position and overrides; an
active one is returned unchanged. The response is the wallet asset with `200`. The asset
SHALL be active and visible to the wallet (a global asset or the wallet's own custom one).

Authorization: any member of the current wallet. Declared errors: `AssetNotFound`
(NotFound, 404) for an unknown, retired or other wallet's asset; `WalletAssetLimitReached`
(Conflict, 409) when a new wallet asset would exceed the limit.

#### Scenario: Member enables global assets
- **GIVEN** global assets UAH and USD exist and W has no wallet assets
- **WHEN** a member of W enables UAH, then USD
- **THEN** both responses are `200`; UAH has `idx` 0 and USD `idx` 1 at the top level, both active, without display name or icon

#### Scenario: Re-enabling restores the settings
- **GIVEN** USD is in W's folder «Валюти» at `idx` 2 with the display name «Долар», and is disabled
- **WHEN** a member enables USD
- **THEN** USD is active again in «Валюти» at `idx` 2 with the display name «Долар»

#### Scenario: Enabling twice is a no-op
- **WHEN** a member enables UAH, which is already enabled in W
- **THEN** the response is `200` with UAH unchanged

#### Scenario: Retired or foreign assets cannot be enabled
- **WHEN** a member of W enables a retired global asset, or a custom asset of wallet X
- **THEN** the response is `404` with `AssetNotFound`, and nothing changes

#### Scenario: Wallet asset limit
- **GIVEN** W has 500 wallet assets, some of them disabled
- **WHEN** a member enables another asset
- **THEN** the response is `409` with `WalletAssetLimitReached`

### Requirement: Update a wallet asset
`PUT /api/wallet-assets/{assetId}` (wallet route) SHALL replace `{ folder?, displayName?,
icon? }` of a wallet asset of the current wallet, enabled or disabled, and return it with
`200`. Changing the folder places the asset last in the new folder and renumbers the old one.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`;
`WalletAssetNotFound` (NotFound, 404) for an asset the wallet has never enabled;
`WalletAssetFolderNotFound` (NotFound, 404) for a folder that is not an `Assets` folder of
the current wallet.

#### Scenario: Member renames and files an asset
- **GIVEN** W has an assets folder «Крипта» holding ETH (0), and BTC at the top level
- **WHEN** a member updates BTC with folder «Крипта» and the display name «Біткоїн»
- **THEN** BTC is in «Крипта» at `idx` 1 with the display name «Біткоїн», and the top level is renumbered

#### Scenario: Folder of another kind is refused
- **WHEN** a member updates a wallet asset with an accounts folder as its folder
- **THEN** the response is `404` with `WalletAssetFolderNotFound`, and nothing changes

#### Scenario: Asset never enabled
- **WHEN** a member of W updates or moves an asset W has never enabled
- **THEN** the response is `404` with `WalletAssetNotFound`

### Requirement: Move and reorder a wallet asset
`POST /api/wallet-assets/{assetId}/move` (wallet route) SHALL move a wallet asset of the
current wallet to `{ folder?, index }` — an `Assets` folder or the top level, at position
`index` among that folder's wallet assets — renumber the old and new folder and return it
with `200`. Ordering changes take the `Assets` tree lock of the wallet, so concurrent moves,
folder deletes and enables never leave gaps, duplicates or orphans.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`
naming `index`; `WalletAssetNotFound`; `WalletAssetFolderNotFound`.

#### Scenario: Reorder within a folder
- **GIVEN** «Валюти» holds UAH (0), USD (1), EUR (2)
- **WHEN** a member moves EUR to «Валюти» at index 0
- **THEN** the order is EUR, UAH, USD

#### Scenario: Move to the top level past the end
- **WHEN** a member moves USD to the top level at index 99
- **THEN** USD is the last top-level wallet asset and «Валюти» is renumbered without gaps

### Requirement: Disable a wallet asset
`POST /api/wallet-assets/{assetId}/disable` (wallet route) SHALL set `isActive` to false and
return the wallet asset with `200`; it keeps its folder, position and overrides, and
disabling a disabled one is a no-op. The wallet's reporting currency SHALL NOT be disabled.
A disabled asset is not offered for new supported assets of accounts and, once entries
exist, for new postings; existing references stay.

Authorization: any member of the current wallet. Declared errors: `WalletAssetNotFound`;
`DisplayAssetCannotBeDisabled` (Conflict, 409) when the asset is the wallet's
`displayAsset`.

#### Scenario: Member disables an asset
- **WHEN** a member disables USD, which the account «Mono Black» lists in `supportedAssets`
- **THEN** the response is `200` with `isActive` false, USD keeps its folder and position, and «Mono Black» still lists USD

#### Scenario: Reporting currency cannot be disabled
- **GIVEN** UAH is W's reporting currency
- **WHEN** a member disables UAH
- **THEN** the response is `409` with `DisplayAssetCannotBeDisabled`, and UAH stays enabled

### Requirement: Reporting currency
A wallet SHALL have an optional reporting currency `displayAsset` (an `AssetId`), null for a
new wallet. It is set or cleared through `PUT /api/wallets/current` (`wallets-settings`). A
non-null asset SHALL be an active wallet asset of the current wallet whose catalogue asset
is active. A reporting currency whose catalogue asset is retired later stays until it is
changed.

`DisplayAssetNotEnabled` (Conflict, 409) SHALL refuse an asset that is not an active wallet asset
of the current wallet.

#### Scenario: Member picks and clears the reporting currency
- **GIVEN** W has enabled UAH
- **WHEN** a member sets the reporting currency to UAH, then to null
- **THEN** both responses are `200`, with `displayAsset` UAH and then null

#### Scenario: Disabled or not enabled asset is refused
- **WHEN** a member sets the reporting currency to a disabled wallet asset, or to a global asset W has not enabled
- **THEN** the response is `409` with `DisplayAssetNotEnabled`, and nothing changes

### Requirement: Postings use enabled assets
A posting's asset SHALL be an active wallet asset of the entry's wallet when the posting is
written (enforced by the ledger, `add-entries`). The wallets module SHALL offer other areas a
check of which assets are enabled and active in the current wallet with an active
catalogue asset.

#### Scenario: Enabled-asset check
- **GIVEN** W has UAH enabled, USD disabled, and UAH's global asset is active
- **WHEN** another area of `wallets` checks UAH, USD and EUR in W's transaction
- **THEN** only UAH is reported as enabled

### Requirement: Wallet asset isolation in the database
The `wallet_assets` table SHALL have Row-Level Security enabled and forced with the
`wallet_isolation` policy, so a transaction sees and writes only rows of its own wallet.
Wallet assets SHALL have no hard delete: no endpoint deletes them. A wallet asset's folder
SHALL be an `Assets` folder of the same wallet, enforced by the database, which also
refuses deleting a folder that holds wallet assets. A wallet's `display_asset_id` SHALL
reference a wallet asset of that wallet, enforced by the database.

#### Scenario: Other wallets' rows are invisible to SQL
- **WHEN** a transaction in W selects all rows of `wallet_assets` while X has wallet assets
- **THEN** it gets W's rows only

#### Scenario: Cross-wallet writes and deletes are refused
- **WHEN** a transaction in W inserts a wallet asset with X's `wallet_id`, or updates or deletes X's rows
- **THEN** the database refuses the insert and changes no rows of X

#### Scenario: Folder of the wrong kind is refused by the database
- **WHEN** a transaction in W inserts a wallet asset whose `folder_id` is W's accounts folder
- **THEN** the database refuses it

#### Scenario: Reporting currency outside the wallet assets is refused by the database
- **WHEN** a transaction in W sets W's `display_asset_id` to an asset W has not enabled
- **THEN** the database refuses it

### Requirement: Wallet assets screen
The «Активи» destination (`/assets`) SHALL show the current wallet's assets (see the mockup snapshot in
`design/wallet-assets/`): the `Assets` folder tree with the wallet assets inside each folder
after its subfolders, each row with its icon, display name (or the asset's name), ticker,
the mark «Свій» for a custom asset and «В архіві» for a retired catalogue asset; clicking a row
opens the asset page. The screen
has «Додати з каталогу», «Створити свій актив» and «Нова папка»; a folder's menu has the
folder actions of the folder tree; an asset's menu has «Налаштувати», «Перемістити…»,
«Вимкнути» or «Увімкнути» and «Відкрити в каталозі». Wallet assets are reordered and moved
between folders by drag & drop on wide layouts and through «Перемістити…» everywhere.
Disabled assets are hidden unless «Показати вимкнені» is on, and are then shown dimmed with
«Вимкнено»; a disabled asset that an account on «Рахунки» still holds (a non-zero balance) is
shown dimmed with «Вимкнено» even when «Показати вимкнені» is off. The reporting currency is picked on «Налаштування» (`wallets-settings`), not here.

«Додати з каталогу» opens a dialog with the global assets only (search, type chips,
«Показати ще»; no scope switch) in which each asset shows «Увімкнено» or an «Увімкнути»
action. Custom assets are not added from a list: «Створити свій актив» creates one, already
enabled. Disabled assets, global or custom, are enabled again from the tree («Показати
вимкнені» → «Увімкнути») or from the detail page. The wallet
asset dialog («Налаштувати») has «Папка» and «Назва в гаманці». The asset detail page shows
the catalogue fields and, when the asset is enabled, its wallet settings with the same
actions. Server errors are shown by code: `ValidationFailed` under its field,
`DisplayAssetCannotBeDisabled` as a toast explaining to pick another reporting currency on
«Налаштування» first, the others as a toast after which the screen reloads. The screen keeps loading,
empty («У гаманці ще немає активів», with «Додати з каталогу» and «Створити свій актив»)
and error states and works on wide and phone layouts.

#### Scenario: Member enables assets from the catalogue
- **WHEN** a member of a new wallet presses «Додати з каталогу», presses «Увімкнути» on UAH and USD and closes the dialog
- **THEN** UAH and USD are shown on the screen at the top level, and the catalogue marks them «Увімкнено» when reopened

#### Scenario: Member creates a custom asset
- **WHEN** a member presses «Створити свій актив», fills type, ticker and name and saves
- **THEN** a toast confirms it, and the asset appears last at the top level marked «Свій»

#### Scenario: Member files an asset in a folder by drag & drop and by dialog
- **WHEN** a member creates the folder «Крипта», drags BTC onto it, then chooses «Перемістити…» on ETH, picks «Крипта» and position first
- **THEN** «Крипта» holds ETH and BTC in that order, and both survive a reload

#### Scenario: Member sets a display name
- **WHEN** a member chooses «Налаштувати» on USD, enters «Долар» in «Назва в гаманці» and saves
- **THEN** the row shows «Долар» with the ticker USD

#### Scenario: Disabled assets are hidden by default
- **WHEN** a member disables BTC
- **THEN** it disappears from the tree, and appears dimmed with «Вимкнено» after turning on «Показати вимкнені», where «Увімкнути» brings it back

#### Scenario: Member picks the reporting currency
- **GIVEN** a member picked UAH as the reporting currency on «Налаштування»
- **WHEN** they open «Активи» and disable UAH
- **THEN** «Активи» has no reporting-currency selector, and a toast asks to pick another reporting currency on «Налаштування» first, and UAH stays enabled

#### Scenario: Empty wallet assets
- **WHEN** a member of a new wallet opens «Активи»
- **THEN** the empty state «У гаманці ще немає активів» offers «Додати з каталогу» and «Створити свій актив»

#### Scenario: Assets have their own destination
- **WHEN** a member opens «Активи» from the navigation, opens USD and presses back
- **THEN** the asset page is at `/assets/{assetId}` and back returns to «Активи», which Налаштування no longer lists

#### Scenario: A disabled asset still held stays visible
- **GIVEN** NEAR is disabled and the account «Earn» holds 24.61830275 NEAR, and DOGE is disabled and held nowhere
- **WHEN** a member opens «Активи» with «Показати вимкнені» off
- **THEN** NEAR is shown dimmed with «Вимкнено» and DOGE is not shown

#### Scenario: Row opens the asset page
- **WHEN** a member clicks the row of USD on «Активи»
- **THEN** the asset page `/assets/{assetId}` of USD opens

### Requirement: Wallet asset icon in the UI
The wallet asset dialog («Налаштувати») SHALL also have «Іконка», which opens the icon picker
with the purpose `Assets` (see `icons-library`). Wherever the web app shows a wallet asset with
its ticker chip as the marker (the «Активи» tree and the asset page header), it
SHALL show the wallet asset's icon instead when it has one, otherwise the asset's own icon
(see `wallets-assets`) when that has one. `IconNotFound` is shown under «Іконка».

#### Scenario: Member gives an asset an icon
- **WHEN** a member opens «Налаштувати» on BTC, picks an icon in «Іконка» and saves
- **THEN** BTC shows that icon in «Активи» and on its asset page

#### Scenario: Asset without an icon
- **WHEN** a member opens «Активи» with UAH where neither the wallet asset nor the asset has an icon
- **THEN** UAH shows its ticker chip as before

#### Scenario: Asset icon is the default
- **WHEN** a member enables the seeded UAH, which has a currency icon, without choosing an icon
- **THEN** UAH shows the currency icon in «Активи» and on its asset page

#### Scenario: Wallet icon overrides the asset icon
- **WHEN** a member picks another icon for UAH in «Налаштувати», and later clears it with «Без іконки»
- **THEN** UAH first shows the picked icon, then the currency icon again
