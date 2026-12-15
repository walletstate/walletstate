import { Component, computed, input, output, signal } from '@angular/core';

import {
  type CheckGroup,
  type CheckNode,
  folderIds,
  itemIds,
} from '../../core/ledger-filter/check-nodes';
import { MaxIds } from '../../core/ledger-filter/ledger-filter';
import { Icon } from '../icon/icon';
import { Input } from '../field/field';

/** What a check tree holds: the items and the folders that are checked (a checked folder stands for what it holds). */
export interface CheckSelection {
  readonly items: readonly string[];
  readonly folders: readonly string[];
}

interface Row {
  readonly key: string;
  readonly heading: string | null;
  readonly node: CheckNode | null;
  readonly depth: number;
  readonly checked: boolean;
  /** Covered by a checked folder above: shown as checked and not selectable. */
  readonly inherited: boolean;
  /** Not selectable: covered by a folder, or unchecked while the filter holds as many values as it may. */
  readonly locked: boolean;
}

/** The tree has a search field from this many items. */
export const SearchFrom = 9;

/**
 * A tree of checkboxes for accounts, categories, assets, subjects or kinds: folders with their items, retired items
 * marked and last. A checked folder covers its items, which show as checked and cannot be changed on their own.
 * Reports the whole selection of the tree on every change; ids the tree does not know are not part of it.
 */
@Component({
  selector: 'ws-check-tree',
  imports: [Icon, Input],
  template: `
    @if (searchable()) {
      <div class="search-box">
        <ws-icon name="search" [size]="16" />
        <input
          wsInput
          type="search"
          autocomplete="off"
          [attr.aria-label]="searchLabel()"
          [attr.placeholder]="searchLabel()"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
      </div>
    }
    <div class="check-tree" role="group" [attr.aria-label]="label()">
      @for (row of rows(); track row.key) {
        @if (row.node; as node) {
          <label
            class="check-row"
            [class.is-folder]="node.folder"
            [class.is-inherited]="row.inherited"
            [class.is-retired]="node.retired"
            [style.--depth]="row.depth"
          >
            <input
              type="checkbox"
              class="visually-hidden"
              [checked]="row.checked"
              [disabled]="row.locked"
              (change)="toggle(node, $any($event.target).checked)"
            />
            <span class="checkbox" [class.on]="row.checked">
              @if (row.checked) {
                <ws-icon name="check" [size]="12" [stroke]="3" />
              }
            </span>
            <span>{{ node.label }}</span>
            @if (node.retired) {
              <span class="muted" i18n="@@ledgerFilter.tree.retired">archived</span>
            }
          </label>
        } @else {
          <p class="check-group">{{ row.heading }}</p>
        }
      }
      @if (rows().length === 0) {
        @if (query().trim()) {
          <p class="check-empty" i18n="@@ledgerFilter.tree.noMatch">Nothing found</p>
        } @else {
          <p class="check-empty" i18n="@@ledgerFilter.tree.empty">Nothing here yet</p>
        }
      }
      @if (itemsFull() || foldersFull()) {
        <p class="form-note" role="status" i18n="@@ledgerFilter.tree.limit">
          You can choose up to {{ maxValues }}
        </p>
      }
    </div>
  `,
  host: { style: 'display: contents' },
})
export class CheckTree {
  readonly groups = input.required<readonly CheckGroup[]>();
  readonly checkedItems = input<readonly string[]>([]);
  readonly checkedFolders = input<readonly string[]>([]);
  /** The section's name, for the group of checkboxes. */
  readonly label = input.required<string>();
  readonly searchLabel = input('');
  /** The filter holds as many ids of this section as it may: unchecked items cannot be added. */
  readonly itemsFull = input(false);
  /** The same for folders. */
  readonly foldersFull = input(false);
  readonly changed = output<CheckSelection>();

  protected readonly maxValues = MaxIds;
  protected readonly query = signal('');

  private readonly nodes = computed(() => this.groups().flatMap((g) => g.nodes));
  private readonly knownItems = computed(() => new Set(itemIds(this.nodes())));
  private readonly knownFolders = computed(() => new Set(folderIds(this.nodes())));
  private readonly items = computed(() => new Set(this.checkedItems()));
  private readonly folders = computed(() => new Set(this.checkedFolders()));

  protected readonly searchable = computed(() => this.knownItems().size >= SearchFrom);

  protected readonly rows = computed<readonly Row[]>(() => {
    const text = this.searchable() ? this.query().trim().toLowerCase() : '';
    const out: Row[] = [];
    const matches = (node: CheckNode): boolean =>
      node.label.toLowerCase().includes(text) || (node.children ?? []).some(matches);
    const walk = (nodes: readonly CheckNode[], depth: number, covered: boolean, all: boolean) => {
      for (const node of nodes) {
        const shown = all || text === '' || matches(node);
        if (!shown) continue;
        const own = node.folder ? this.folders().has(node.id) : this.items().has(node.id);
        const full = node.folder ? this.foldersFull() : this.itemsFull();
        out.push({
          key: node.id,
          heading: null,
          node,
          depth,
          checked: covered || own,
          inherited: covered,
          locked: covered || (!own && full),
        });
        if (node.folder)
          walk(
            node.children ?? [],
            depth + 1,
            covered || own,
            all || (text !== '' && node.label.toLowerCase().includes(text)),
          );
      }
    };
    this.groups().forEach((group, i) => {
      const before = out.length;
      walk(group.nodes, 0, false, false);
      if (group.label && out.length > before)
        out.splice(before, 0, {
          key: `group:${i}`,
          heading: group.label,
          node: null,
          depth: 0,
          checked: false,
          inherited: false,
          locked: false,
        });
    });
    return out;
  });

  protected toggle(node: CheckNode, checked: boolean): void {
    const items = new Set([...this.items()].filter((id) => this.knownItems().has(id)));
    const folders = new Set([...this.folders()].filter((id) => this.knownFolders().has(id)));
    const own = node.folder ? folders : items;
    if (checked) {
      if (node.folder ? this.foldersFull() : this.itemsFull()) return;
      own.add(node.id);
      // What the folder covers needs no mark of its own.
      for (const id of itemIds(node.children ?? [])) items.delete(id);
      for (const id of folderIds(node.children ?? [])) folders.delete(id);
    } else {
      own.delete(node.id);
    }
    this.changed.emit({ items: [...items], folders: [...folders] });
  }
}
