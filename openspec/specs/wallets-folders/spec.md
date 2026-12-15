# wallets-folders Specification

## Purpose

Folder trees of a wallet in the `wallets` module: nested folders for accounts and for assets with server-kept order, sibling-unique names and depth and size limits, Row-Level Security on the `folders` table, and the folder tree on the web app's «Рахунки» screen.

## Requirements

### Requirement: Folder fields and validation
A `Folder` (folder, [domain-model.md](../../project/architecture/domain-model.md#folder))
SHALL have `id`, `kind` (`Accounts` | `Assets` | `Income` | `Expense` | `Subjects`), `parent` (a
`FolderId` or null for the top level), `name` and `idx` (its position among its siblings,
`0` first). The API SHALL NOT expose the wallet a folder belongs to. Folders of one wallet
and kind form a tree; `Accounts` holds asset, liability and equity accounts, `Income` and
`Expense` hold the categories, `Assets` holds wallet assets, `Subjects` holds subjects:

| Rule | Value |
| --- | --- |
| `name` | 1–64 characters after trimming; unique among siblings (same wallet, kind and parent), compared case-insensitively |
| depth | at most 5 levels; a top-level folder is level 1 |
| `parent` | a folder of the same wallet and kind; never the folder itself or one of its descendants |
| `idx` | kept by the server: siblings are numbered `0..n-1` without gaps after every change |
| count | at most 500 folders per wallet and kind |

The kind is fixed at creation. Bodies SHALL be validated field by field, reporting every
invalid field at once as `ValidationFailed` (Invalid, 400).

#### Scenario: Blank and long names are rejected
- **WHEN** a member creates a folder with a blank name, or renames one to a 65-character name
- **THEN** the response is `400` with `ValidationFailed` naming `name`, and nothing changes

#### Scenario: Name is trimmed
- **WHEN** a member creates a folder named «  Банки  »
- **THEN** the folder's name is «Банки»

#### Scenario: Category folders are separate trees
- **WHEN** a member creates an `Expense` folder «Їжа» and an `Income` folder «Їжа»
- **THEN** both are created, and listing `kind=Expense` returns only the first

#### Scenario: Subject folders are their own tree
- **WHEN** a member creates a `Subjects` folder «Депозити» while an `Accounts` folder «Депозити» exists
- **THEN** it is created, and listing `kind=Subjects` returns only it

### Requirement: List folders
`GET /api/folders?kind={Accounts|Assets|Income|Expense|Subjects}` (wallet route) SHALL return all folders of the
current wallet with that kind as a flat list ordered by depth-first position (each folder
followed by its subfolders, siblings by `idx`), so the client builds the tree from
`parent`. The list is not paged: it is bounded by the folder limit. `kind` is required.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`
naming `kind` when it is missing or unknown.

#### Scenario: Only the wallet's folders of the requested kind are listed
- **GIVEN** wallet W has accounts folders «Банки» › «Monobank» and «Готівка», an assets folder «Крипта», and wallet X has an accounts folder «Брокери»
- **WHEN** a member of W lists `kind=Accounts`
- **THEN** the response is «Банки», «Monobank» (parent «Банки»), «Готівка» in that order, with no «Крипта» and nothing from X

#### Scenario: Fresh wallet has no folders
- **WHEN** a member of a new wallet lists any kind
- **THEN** the list is empty

#### Scenario: Kind is required
- **WHEN** a member lists folders without `kind` or with `kind=Categories`
- **THEN** the response is `400` with `ValidationFailed` naming `kind`

### Requirement: Create a folder
`POST /api/folders` (wallet route) SHALL create a folder from `{ kind, parent?, name }` in
the current wallet, placed last among its new siblings, and return it with `201`.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`
(Invalid, 400); `ParentFolderNotFound` (NotFound, 404) when `parent` is not a folder of the
current wallet with the same kind; `FolderNameTaken` (Conflict, 409) when a sibling has the
name; `FolderTooDeep` (Conflict, 409) when the folder would be on level 6;
`FolderLimitReached` (Conflict, 409) when the wallet already has 500 folders of the kind.

#### Scenario: Member creates top-level and nested folders
- **WHEN** a member of W creates accounts folder «Банки», then «Готівка», then «Monobank» with parent «Банки»
- **THEN** each response is `201`; «Банки» has `idx` 0 and «Готівка» `idx` 1 at the top level, and «Monobank» has parent «Банки» and `idx` 0

#### Scenario: Sibling names are unique regardless of case
- **GIVEN** W has a top-level accounts folder «Банки»
- **WHEN** a member creates a top-level accounts folder «банки»
- **THEN** the response is `409` with `FolderNameTaken` and nothing is created

#### Scenario: Same name under another parent or kind is allowed
- **GIVEN** W has accounts folders «Банки» › «Картки»
- **WHEN** a member creates an accounts folder «Картки» at the top level and an assets folder «Банки»
- **THEN** both are created

#### Scenario: Parent from another kind or wallet is not found
- **WHEN** a member of W creates an accounts folder whose parent is W's assets folder, or a folder of wallet X
- **THEN** the response is `404` with `ParentFolderNotFound` and nothing is created

#### Scenario: Sixth level is refused
- **GIVEN** W has a chain of five nested accounts folders
- **WHEN** a member creates a folder inside the fifth
- **THEN** the response is `409` with `FolderTooDeep` and nothing is created

#### Scenario: Folder limit
- **GIVEN** W has 500 accounts folders
- **WHEN** a member creates another accounts folder
- **THEN** the response is `409` with `FolderLimitReached`; creating an assets folder still works

### Requirement: Rename a folder
`PUT /api/folders/{folderId}` (wallet route) SHALL replace the name of a folder of the
current wallet from `{ name }` and return the folder with `200`; parent and position stay.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`;
`FolderNotFound` (NotFound, 404) for an unknown id or another wallet's folder;
`FolderNameTaken` (Conflict, 409) when another sibling has the name (renaming to the same
name with a different case is allowed).

#### Scenario: Member renames a folder
- **WHEN** a member of W renames «Банки» to «Банки й картки»
- **THEN** the response is `200` with the new name and the same parent and `idx`

#### Scenario: Case-only rename
- **WHEN** a member renames «банки» to «Банки»
- **THEN** the response is `200` with «Банки»

#### Scenario: Rename to a sibling's name
- **GIVEN** top-level folders «Банки» and «Готівка»
- **WHEN** a member renames «Готівка» to «БАНКИ»
- **THEN** the response is `409` with `FolderNameTaken` and nothing changes

#### Scenario: Another wallet's folder is not found
- **WHEN** a member of W renames, moves or deletes a folder of wallet X, or an unknown id
- **THEN** the response is `404` with `FolderNotFound` and nothing changes

### Requirement: Move and reorder a folder
`POST /api/folders/{folderId}/move` (wallet route) SHALL move a folder of the current
wallet, with its whole subtree, to `{ parent?, index }`: `parent` null is the top level;
`index` is the position among the new siblings (`0` first; a value past the end places it
last). The old and new sibling lists are renumbered without gaps; moving within the same
parent is a reorder. The response is the folder with `200`.

Authorization: any member of the current wallet. Declared errors: `ValidationFailed`
naming `index` when negative; `FolderNotFound` (NotFound, 404); `ParentFolderNotFound`
(NotFound, 404) when `parent` is not a folder of the same wallet and kind; `FolderCycle`
(Conflict, 409) when `parent` is the folder itself or one of its descendants;
`FolderNameTaken` (Conflict, 409) when a new sibling has the name; `FolderTooDeep`
(Conflict, 409) when any folder of the moved subtree would end up below level 5.

#### Scenario: Reorder among siblings
- **GIVEN** top-level folders «Банки» (0), «Готівка» (1), «Депозити» (2)
- **WHEN** a member moves «Депозити» to `{ parent: null, index: 0 }`
- **THEN** the order is «Депозити» (0), «Банки» (1), «Готівка» (2)

#### Scenario: Move into another folder with the subtree
- **GIVEN** «Банки» › «Monobank» › «Картки» and a top-level «Архів» with one subfolder
- **WHEN** a member moves «Monobank» to `{ parent: «Архів», index: 0 }`
- **THEN** «Monobank» is first in «Архів», «Картки» stays inside «Monobank», and «Банки» has no subfolders

#### Scenario: Index past the end places it last
- **WHEN** a member moves a folder to `{ parent: «Архів», index: 99 }` while «Архів» has two subfolders
- **THEN** the folder has `idx` 2 in «Архів»

#### Scenario: Folder cannot move into its own subtree
- **WHEN** a member moves «Банки» into «Банки» or into its descendant «Картки»
- **THEN** the response is `409` with `FolderCycle` and nothing changes

#### Scenario: Moved subtree must fit the depth limit
- **GIVEN** a folder with three levels below it and a target folder on level 3
- **WHEN** a member moves the folder into the target
- **THEN** the response is `409` with `FolderTooDeep` and nothing changes

#### Scenario: Name taken in the target
- **WHEN** a member moves «Картки» into a folder that already has «картки»
- **THEN** the response is `409` with `FolderNameTaken` and nothing changes

#### Scenario: Negative index
- **WHEN** a member moves a folder with `index: -1`
- **THEN** the response is `400` with `ValidationFailed` naming `index`

### Requirement: Delete an empty folder
`DELETE /api/folders/{folderId}` (wallet route) SHALL delete a folder of the current wallet
that has no subfolders, no accounts, no wallet assets and no subjects (retired or disabled ones
included), renumber its former siblings, and return `204`.

Authorization: any member of the current wallet. Declared errors: `FolderNotFound`
(NotFound, 404); `FolderNotEmpty` (Conflict, 409) when the folder has subfolders,
accounts, wallet assets or subjects.

#### Scenario: Member deletes an empty folder
- **GIVEN** top-level folders «Банки» (0), «Готівка» (1), «Депозити» (2), «Готівка» empty
- **WHEN** a member deletes «Готівка»
- **THEN** the response is `204`, «Готівка» is gone, and «Депозити» has `idx` 1

#### Scenario: Non-empty folder cannot be deleted
- **WHEN** a member deletes «Банки», which has the subfolder «Monobank»
- **THEN** the response is `409` with `FolderNotEmpty` and nothing is deleted

#### Scenario: Folder with accounts cannot be deleted
- **WHEN** a member deletes «Архів», which has no subfolders and holds only the retired account «Privat»
- **THEN** the response is `409` with `FolderNotEmpty` and nothing is deleted

#### Scenario: Folder with wallet assets cannot be deleted
- **WHEN** a member deletes the assets folder «Крипта», which has no subfolders and holds only the disabled wallet asset BTC
- **THEN** the response is `409` with `FolderNotEmpty` and nothing is deleted

#### Scenario: Folder with subjects cannot be deleted
- **WHEN** a member deletes the subjects folder «Депозити», which has no subfolders and holds only the retired subject «Депозит 2024»
- **THEN** the response is `409` with `FolderNotEmpty` and nothing is deleted

### Requirement: Folder isolation in the database
The `folders` table SHALL have Row-Level Security enabled and forced with the
`wallet_isolation` policy: a transaction sees, inserts, updates and deletes only rows of
its own wallet; a transaction with no wallet sees and writes none. A folder's parent SHALL
belong to the same wallet and kind, enforced by the database, and a folder with
subfolders cannot be deleted at the database level either.

#### Scenario: Other wallets' folders are invisible to SQL
- **WHEN** a transaction in wallet W selects all rows of `folders` while X has folders
- **THEN** it gets W's rows only

#### Scenario: A transaction cannot write another wallet's rows
- **WHEN** a transaction in wallet W inserts a row with X's `wallet_id`, or updates or deletes X's rows
- **THEN** the database refuses the insert and changes no rows of X

#### Scenario: No wallet, no rows
- **WHEN** a transaction with no wallet selects or inserts folders
- **THEN** it sees no rows and the insert is refused

#### Scenario: Parent of another kind is refused by the database
- **WHEN** a transaction in W inserts an accounts folder whose `parent_id` is W's assets folder
- **THEN** the database refuses it

### Requirement: Accounts folder tree screen
The «Рахунки» destination and the «Доходи» and «Витрати» tabs of «Категорії» SHALL each show the
current wallet's folder tree of its kind (`Accounts`, `Income`, `Expense`) together with its
accounts (see the mockup snapshots in `design/folders/` and `design/accounts/`): folders with
expand / collapse, a «Нова папка» action, and per folder the actions «Нова підпапка»,
«Новий рахунок тут» (on «Доходи» and «Витрати»: «Нова категорія тут»), «Перейменувати», «Перемістити…» and «Видалити». Folders are moved and
reordered by drag & drop on wide layouts and through the «Перемістити…» dialog (target
folder or «Верхній рівень», position) everywhere, including the keyboard and phones. Names
are entered in a dialog; deleting asks for confirmation. Each tree SHALL have loading, empty
and error states and work on wide and phone layouts. Server errors are shown by code:
`FolderNameTaken` under the name field, `FolderTooDeep`, `FolderCycle`, `FolderNotEmpty`,
`FolderLimitReached` and `FolderNotFound` / `ParentFolderNotFound` as a toast, after which the
tree reloads.

#### Scenario: Empty accounts screen
- **WHEN** a member of a new wallet opens «Рахунки»
- **THEN** it shows the empty state with «Новий рахунок» and «Нова папка», and the «Системні рахунки» block

#### Scenario: Member creates a folder and a subfolder
- **WHEN** a member presses «Нова папка», enters «Банки» and saves, then chooses «Нова підпапка» on «Банки» and saves «Monobank»
- **THEN** the dialog closes each time, a toast confirms it, and the tree shows «Банки» with «Monobank» inside, expanded

#### Scenario: Folders belong to their tab
- **WHEN** a member creates the folder «Їжа» on «Витрати»
- **THEN** «Їжа» is shown on «Витрати» only

#### Scenario: Taken name is shown on the field
- **WHEN** a member creates a top-level folder «банки» while «Банки» exists
- **THEN** the dialog stays open with «Папка з такою назвою тут уже є.» under «Назва»

#### Scenario: Member renames a folder
- **WHEN** a member chooses «Перейменувати» on «Банки», enters «Банки й картки» and saves
- **THEN** the tree shows the new name in the same place

#### Scenario: Member reorders and moves by drag & drop
- **WHEN** a member drags «Депозити» above «Банки», then drags «Monobank» onto «Архів»
- **THEN** «Депозити» is first and «Monobank» is inside «Архів», and the order survives a reload

#### Scenario: Member moves a folder with the dialog
- **WHEN** a member chooses «Перемістити…» on «Monobank», picks «Верхній рівень» and position first, and confirms
- **THEN** «Monobank» is the first top-level folder

#### Scenario: Invalid drop targets are not offered
- **WHEN** a member drags «Банки» over its own subfolder, or the «Перемістити…» dialog for «Банки» lists targets
- **THEN** «Банки» and its descendants are not drop targets and are not offered in the dialog

#### Scenario: Member deletes an empty folder
- **WHEN** a member chooses «Видалити» on an empty folder and confirms
- **THEN** the folder disappears and a toast confirms it

#### Scenario: Non-empty folder delete is explained
- **WHEN** a member chooses «Видалити» on a folder with subfolders or accounts
- **THEN** the confirmation says the folder must be emptied first and offers no delete, or, if the tree was stale, the server's `FolderNotEmpty` is shown and the tree reloads

### Requirement: Assets folder tree screen
The «Активи» destination (`/assets`) SHALL show the current wallet's `Assets` folder tree together with its
wallet assets (see `design/wallet-assets/` and `wallets-wallet-assets`) with the same folder
behaviour as «Рахунки»: expand / collapse, «Нова папка», per folder «Нова
підпапка», «Перейменувати», «Перемістити…» and «Видалити», drag & drop on wide layouts and
the «Перемістити…» dialog everywhere, names in a dialog, confirmation before deleting, and
server errors shown by code as on «Рахунки». The delete explanation counts the
folder's wallet assets. The folder limit toast SHALL name the kind of folders it is about
(accounts, income or expense categories, or assets).

#### Scenario: Member builds the assets tree
- **WHEN** a member presses «Нова папка» on «Активи», saves «Крипта», then chooses «Нова підпапка» on «Крипта» and saves «Стейблкоїни»
- **THEN** the tree shows «Крипта» with «Стейблкоїни» inside, and «Рахунки» and «Категорії» do not show them

#### Scenario: Folder with wallet assets cannot be deleted
- **WHEN** a member chooses «Видалити» on «Крипта», which holds BTC
- **THEN** the dialog explains that the folder must be emptied first and offers no delete

#### Scenario: Folder limit names the kind
- **WHEN** a member creates an assets folder while the wallet has 500 assets folders
- **THEN** the toast says the limit of asset folders is reached
