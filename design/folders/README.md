# Папки

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/2Egiu8G28XNywfLyMnYZgL> |
| Approved version | `1795608191-2f6a`, approved by the owner on 2026-11-25 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-folders` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Рахунки · дерево папок, wide, light: «Нова папка» in the toolbar, the row menu open on «[A] Monobank» |
| `mockup/tree-phone.html` | Рахунки · дерево, phone, light: «⋯» on every row, «Нова папка» under the tree, «Перемістити…» hint |
| `mockup/drag.html` | Drag, wide, light: two cases — into a folder (frame on the target, ghost «+ 2 папки») and reorder (accent line with a ring at the indent); dimmed subtree and non-droppable rows |
| `mockup/folder-dialog.html` | Нова підпапка, wide, light: name «[v] monobank» taken, «Папка з такою назвою тут уже є.» under «Назва» |
| `mockup/rename-phone-dark.html` | Перейменувати папку, phone, dark: name field with a hint, «Скасувати» and «Зберегти» |
| `mockup/move-dialog.html` | Перемістити папку, wide, dark: target list with indented folders and «Верхній рівень», position select «Першою / Після … / Останньою» |
| `mockup/delete-dialogs.html` | Видалити, wide, light: an empty folder (plain confirmation, `btn-danger`) and a folder with subfolders (list of them, only «Зрозуміло») |
| `mockup/empty-phone.html` | Рахунки порожні, phone, light: «Папок ще немає» with «Нова папка» |
| `mockup/states.html` | Стани, wide, light: tree loading skeleton, load error with request id, three toasts (created, deleted, could not move) |

## Decisions shown in the mockups

- The folder tree lives on «Рахунки». Accounts come later with `add-accounts`; the tree shows folders only.
- Each row has a «⋯» menu with «Нова підпапка», «Перейменувати», «Перемістити…» and «Видалити» (danger, last).
  On wide the button appears on hover; on phone it is always shown.
- Drag and drop is on wide only. The middle third of a row drops the folder into the target (drop-target
  frame). The upper and lower thirds place it before or after (accent line with a ring at the indent of the
  new level).
- While dragging, the dragged folder and its subtree are dimmed and are not valid targets. The drag ghost
  shows «+ N папки» when the folder has subfolders.
- «Перемістити…» works everywhere. Its list shows the allowed targets indented, with «Верхній рівень» at the top.
  It hides the folder itself, its subtree, and every target that would push the tree past 5 levels. The position
  select sets «Першою», «Після …» or «Останньою».
- A taken name is an error under the «Назва» field («Папка з такою назвою тут уже є.»), not a toast.
- Deleting an empty folder is a plain confirmation with `btn-danger`, with no typing of the name: an empty
  folder is trivially recreated. A folder with subfolders gets an explanation that lists them and only «Зрозуміло».
- Errors after a drop, or a stale tree, come as toasts. The tree reverts to its place after a failed drop and
  reloads after a stale one.
- Rules shown in the canvas notes: name 1–64 characters, unique among siblings (case-insensitive); up to 5 levels;
  up to 500 folders per wallet; the server keeps the order and a new folder goes last.

## Gaps

- The new tree states (insert line, dimmed non-droppable rows, drop-target frame, drag ghost, row action button)
  are drawn with inline styles in the mockups; they are now design-system classes (`.tree-action`, `.tree-label`,
  `.drop-before` / `.drop-after`, `.dragging`, `.no-drop`, `.tree-ghost`, see `components/tree.html`) used by `ui/tree`.
- Main shows no «Архів» folder, while Drag and Move use it. The sample data differs between artboards.
- Static screens: menus and dialogs are drawn open; the drag is drawn as two frozen states (into, and before/after).
  Behaviour, keyboard moves and the drag itself are in the spec.
- The loading state is drawn as a skeleton only. The disabled buttons while a request runs are not drawn.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Built

- Dialog subtitles («У папці «X»», ««X» разом із N підпапками») are a note line at the top of the dialog body:
  the dialog component has no subtitle slot.
- The tree card has no inner padding; the loading skeleton uses the standard 30px marks.
- «Нова папка» is a toolbar button at every width; the phone mockup has it under the tree.
- Drag & drop is on only for wide, fine-pointer, hover-capable layouts; elsewhere «Перемістити…» is the way to move.
- The folder-limit toast names accounts folders; it becomes kind-aware with the asset-folders UI (`add-wallet-assets`).

## Edited after approval

`restructure-navigation` (2026-11-26) edited this snapshot without a new artifact version:
«подія» → «операція» in every text, and the sidebar and phone bar of the approved shell
(`design/shell/`, nine destinations). Categories, subjects and assets screens show their own
destination instead of a «Рахунки» tab or Налаштування; the screens themselves are unchanged.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795608191-2f6a` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
