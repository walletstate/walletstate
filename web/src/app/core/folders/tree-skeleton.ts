import { Component } from '@angular/core';

/** The rows of a folder tree while it loads. */
@Component({
  selector: 'ws-tree-skeleton',
  host: { style: 'display: contents' },
  template: `
    <div
      class="card"
      aria-busy="true"
      i18n-aria-label="@@folders.loading"
      aria-label="Loading folders"
    >
      <div class="tree">
        @for (row of rows; track $index) {
          <div class="tree-item" [style.--depth]="row.depth">
            <span class="skeleton skeleton-mark"></span>
            <span class="skeleton skeleton-title" [style.width.%]="row.width"></span>
          </div>
        }
      </div>
    </div>
  `,
})
export class TreeSkeleton {
  protected readonly rows = [
    { depth: 0, width: 40 },
    { depth: 1, width: 55 },
    { depth: 1, width: 35 },
    { depth: 0, width: 30 },
    { depth: 0, width: 45 },
  ];
}
