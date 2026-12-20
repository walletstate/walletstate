## Context

`.search-box` has `flex: 1 1 280px` for toolbars, which are rows. `ws-check-tree` is `display: contents`, so inside
`.field`, a column, the 280 px became a height. The filter panel and the pickers already override it.

## Decisions

- **`.field .search-box` does not flex**, as in the filter panel; the base rule stays for toolbars.
- **Always the path for a nested folder**, not only when names clash: a line does not change its name because another
  was added. `FolderTree.path` gives it.
- **`cdkFocusInitial` on the name field**: the CDK honours it before the first tabbable element, which is «Закрити».
