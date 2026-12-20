import {
  CdkDrag,
  type CdkDragEnd,
  type CdkDragMove,
  CdkDragPlaceholder,
  CdkDragPreview,
  CdkDropList,
} from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  Component,
  computed,
  contentChild,
  Directive,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  TemplateRef,
  afterNextRender,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import type { AmountAsset } from '../../core/format/amount';
import { Amount } from '../amount/amount';
import { Chip, type ChipTone } from '../chip/chip';
import { EntityIcon } from '../entity-icon/entity-icon';
import { Icon } from '../icon/icon';
import { TagOverflow } from '../tag/tag-overflow';
import { TagOverflowScope } from '../tag/tag-overflow-scope';
import type { IconName } from '../icon/icons';
import { DropIndex, type DropZone, type TreeMove, zoneAt } from './tree-drop';

export type { DropZone, TreeMove } from './tree-drop';

export interface TreeNode {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
  /** The picture of the entity's icon, shown instead of `icon` or `chip`, which come back while it loads and when it cannot. */
  readonly iconId?: string;
  /** Colour of the icon: an account's type. */
  readonly iconTone?: 'accent' | 'warn';
  readonly children?: readonly TreeNode[];
  /** A monogram shown instead of the icon: a wallet asset's ticker. */
  readonly chip?: { readonly text: string; readonly tone: ChipTone };
  /** A leaf that is not a folder (an account, a wallet asset): it shows `pills` and `tickers` after its name and is not counted as a folder. */
  readonly account?: boolean;
  readonly pills?: readonly string[];
  /** Pills after `tickers`; an accent one stands out: a wallet asset's «Свій». */
  readonly notes?: readonly { readonly text: string; readonly accent?: boolean }[];
  readonly tickers?: string;
  /** Router commands of the page the label leads to: an account's page. */
  readonly link?: readonly string[];
  /** Query parameters of that page (the date of the figures an account's page keeps). */
  readonly linkQuery?: Readonly<Record<string, string>>;
  /** What the node holds, shown at the end of the row: an account's balances. */
  readonly balances?: readonly {
    readonly asset: string;
    readonly value: string;
    readonly shown: AmountAsset;
  }[];
  /** The leaf's tags, each a button that applies itself as the filter (`tagApply`). */
  readonly tags?: readonly { readonly key: string; readonly value: string }[];
  /** A retired account is shown dimmed. */
  readonly dimmed?: boolean;
  /** What the node is worth in the reporting currency: a foreign balance's `≈ value`, or a folder's sum. */
  readonly worth?: TreeWorth;
}

/** `amount` is null when nothing under the node has a price; `approx` marks a value converted from other assets. */
export interface TreeWorth {
  readonly amount: string | null;
  readonly asset: AmountAsset;
  readonly approx: boolean;
  /** Some of what the node holds has no price and is left out of the amount. */
  readonly partial: boolean;
  /** The node holds only the reporting currency: its balance is its value, and the row shows it in the value column alone. */
  readonly exact?: boolean;
}

export type TreeBalance = NonNullable<TreeNode['balances']>[number];

/** The row and the part of it the pointer is over while dragging. */
export interface TreeOver {
  readonly id: string;
  readonly zone: DropZone;
}

interface VisibleNode {
  readonly node: TreeNode;
  readonly depth: number;
  readonly parent: string | null;
}

/** The row actions: an `<ng-template wsTreeActions let-node>` rendered at the end of every row. */
@Directive({ selector: 'ng-template[wsTreeActions]' })
export class TreeActions {
  readonly template = inject<TemplateRef<{ $implicit: TreeNode; active: boolean }>>(TemplateRef);

  static ngTemplateContextGuard(
    _: TreeActions,
    _ctx: unknown,
  ): _ctx is { $implicit: TreeNode; active: boolean } {
    return true;
  }
}

/** The «⋯» button of a row; it does not select or toggle the row, nor take its arrow keys. */
@Directive({
  selector: 'button[wsTreeAction]',
  host: {
    class: 'icon-btn tree-action',
    type: 'button',
    'aria-haspopup': 'menu',
    '[attr.aria-label]': 'label()',
    '[attr.tabindex]': 'active() ? 0 : -1',
    '(click)': '$event.stopPropagation()',
    '(keydown)': '$event.stopPropagation()',
  },
})
export class TreeAction {
  readonly label = input.required<string>();
  /** True on the row that is the tree's tab stop, so only one «⋯» button is reached with Tab. */
  readonly active = input(false);
}

/**
 * Folder tree (accounts, assets) with arrow-key navigation; children are shown inline.
 * With `draggable`, a row is dragged onto another row: its upper third drops before it, the lower third
 * after it, the middle into it. `move` reports where; `canDrop` says which places are allowed.
 */
@Component({
  selector: 'ws-tree',
  imports: [
    CdkDrag,
    CdkDragPlaceholder,
    CdkDragPreview,
    CdkDropList,
    Chip,
    EntityIcon,
    Icon,
    NgTemplateOutlet,
    RouterLink,
    Amount,
    TagOverflow,
  ],
  providers: [TagOverflowScope],
  template: `
    <div
      class="tree"
      role="tree"
      cdkDropList
      [cdkDropListSortingDisabled]="true"
      [attr.aria-label]="label()"
    >
      @for (item of visible(); track item.node.id) {
        <div
          class="tree-item"
          role="treeitem"
          cdkDrag
          [cdkDragDisabled]="!draggable()"
          [cdkDragData]="item.node.id"
          (cdkDragStarted)="dragId.set(item.node.id)"
          (cdkDragMoved)="dragMoved($event)"
          (cdkDragEnded)="dragEnded($event)"
          [style.--depth]="item.depth"
          [class.selected]="item.node.id === selected()"
          [class.collapsed]="isCollapsed(item.node)"
          [class.tree-leaf]="item.node.account"
          [class.tree-chip]="!!item.node.chip"
          [class.is-retired]="item.node.dimmed"
          [class.no-drop]="noDrop().has(item.node.id)"
          [class.drop-target]="mark(item.node.id) === 'into'"
          [class.drop-before]="mark(item.node.id) === 'before'"
          [class.drop-after]="mark(item.node.id) === 'after'"
          [attr.aria-labelledby]="labelId(item.node.id)"
          [attr.aria-selected]="item.node.id === selected()"
          [attr.aria-expanded]="item.node.children?.length ? !isCollapsed(item.node) : null"
          [attr.tabindex]="item.node.id === focusId() ? 0 : -1"
          [attr.data-id]="item.node.id"
          (click)="activate(item.node, $event)"
          (keydown)="key($event, item)"
        >
          <span class="tree-caret">
            @if (item.node.children?.length) {
              <ws-icon name="caret" [size]="14" />
            }
          </span>
          <span class="tree-icon">
            <ws-entity-icon
              [iconId]="item.node.iconId"
              [size]="item.node.chip ? 'lg' : 'md'"
              [round]="!!item.node.chip"
            >
              @if (item.node.icon; as icon) {
                <ws-icon [name]="icon" [size]="16" [style.color]="tone(item.node)" />
              }
              @if (item.node.chip; as chip) {
                <ws-chip asset size="sm" [tone]="chip.tone">{{ chip.text }}</ws-chip>
              }
            </ws-entity-icon>
          </span>
          <span class="tree-body">
            <span class="tree-name">
              @if (item.node.link; as link) {
                <a
                  class="tree-label"
                  [id]="labelId(item.node.id)"
                  [attr.title]="item.node.label"
                  [routerLink]="link"
                  [queryParams]="item.node.linkQuery"
                  >{{ item.node.label }}</a
                >
              } @else {
                <span
                  class="tree-label"
                  [id]="labelId(item.node.id)"
                  [attr.title]="item.node.label"
                  >{{ item.node.label }}</span
                >
              }
              @if (
                item.node.account &&
                (item.node.pills?.length || item.node.notes?.length || item.node.tickers)
              ) {
                <span class="tree-meta">
                  @for (pill of item.node.pills; track pill) {
                    <span class="pill">{{ pill }}</span>
                  }
                  @if (item.node.tickers; as tickers) {
                    <span class="tree-tickers">{{ tickers }}</span>
                  }
                  @for (note of item.node.notes; track note.text) {
                    <span class="pill" [class.pill-accent]="note.accent">{{ note.text }}</span>
                  }
                </span>
              }
            </span>
            @if (hasDetails(item.node)) {
              <span class="tree-details">
                @if (item.node.account && item.node.tags?.length) {
                  <span class="tag-tree-tags">
                    <ws-tag-overflow
                      [tags]="item.node.tags ?? []"
                      [tagLabel]="tagLabel"
                      (apply)="tagApply.emit($event)"
                    />
                  </span>
                }
                @if (item.node.balances?.length || item.node.worth) {
                  <span class="tree-balance">
                    @if (item.node.balances?.length && !item.node.worth?.exact) {
                      <span class="tree-balances">
                        @for (b of item.node.balances; track b.asset) {
                          <span class="tree-amt"
                            ><ws-amount [value]="b.value" [asset]="b.shown"
                          /></span>
                        }
                      </span>
                    }
                    @if (item.node.worth; as w) {
                      <span
                        class="tree-worth"
                        [class.row-balance]="!!item.node.balances?.length && !w.exact"
                      >
                        @if (w.exact && item.node.balances?.[0]; as b) {
                          <ws-amount [value]="b.value" [asset]="b.shown" />
                        } @else {
                          <ng-container
                            *ngTemplateOutlet="
                              worth;
                              context: { $implicit: w, leaf: !!item.node.balances?.length }
                            "
                          />
                        }
                      </span>
                    }
                  </span>
                }
              </span>
            }
          </span>
          <ng-content />
          @if (actions(); as slot) {
            <ng-container
              [ngTemplateOutlet]="slot.template"
              [ngTemplateOutletContext]="{
                $implicit: item.node,
                active: item.node.id === focusId(),
              }"
            />
          }
          <div class="tree-item dragging" [style.--depth]="item.depth" *cdkDragPlaceholder>
            <span class="tree-caret"></span>
            <span class="tree-icon">
              <ws-entity-icon
                [iconId]="item.node.iconId"
                [size]="item.node.chip ? 'lg' : 'md'"
                [round]="!!item.node.chip"
              >
                @if (item.node.icon; as icon) {
                  <ws-icon [name]="icon" [size]="16" />
                }
                @if (item.node.chip; as chip) {
                  <ws-chip asset size="sm" [tone]="chip.tone">{{ chip.text }}</ws-chip>
                }
              </ws-entity-icon>
            </span>
            <span class="tree-body">
              <span class="tree-name"
                ><span class="tree-label">{{ item.node.label }}</span></span
              >
            </span>
          </div>
          <span class="tree-ghost" *cdkDragPreview>
            @if (item.node.icon; as icon) {
              <ws-icon [name]="icon" [size]="16" />
            }
            {{ item.node.label }}
            @if (below(item.node); as count) {
              <small i18n="@@tree.dragMore"
                >+ {count, plural, one {{{ count }} folder} other {{{ count }} folders}}</small
              >
            }
          </span>
        </div>
      }
    </div>
    <ng-template #worth let-w let-leaf="leaf">
      @if (w.amount !== null) {
        @if (w.approx) {
          <span aria-hidden="true">≈</span>
        }
        <ws-amount [value]="w.amount" [asset]="w.asset" [exact]="false" />
        @if (w.partial) {
          <span i18n="@@tree.worthPartial">· partly</span>
        }
      } @else if (leaf) {
        <span i18n="@@tree.worthNoPrice">≈ no price</span>
      } @else {
        <span i18n="@@tree.worthNotCounted">not counted</span>
      }
    </ng-template>
  `,
})
export class Tree {
  readonly nodes = input.required<readonly TreeNode[]>();
  readonly label = input.required<string>();
  readonly selected = model<string | null>(null);
  readonly draggable = input(false, { transform: booleanAttribute });
  /** Whether a drop would be allowed; places it rejects are not offered while dragging. */
  readonly canDrop = input<(move: TreeMove, over: TreeOver) => boolean>(() => true);
  readonly move = output<TreeMove>();
  /** A tag on a row was clicked. */
  readonly tagApply = output<{ readonly key: string; readonly value: string }>();

  protected readonly actions = contentChild(TreeActions);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly overflow = inject(TagOverflowScope);
  /** The folders that are folded; a page may bind it to keep them folded while the tree is away. */
  readonly collapsedIds = model<ReadonlySet<string>>(new Set());
  private readonly focused = signal<string | null>(null);
  protected readonly dragId = signal<string | null>(null);
  private justDragged = false;
  private readonly over = signal<TreeOver | null>(null);

  constructor() {
    afterNextRender(() => this.overflow.observe(this.host.nativeElement));
  }

  protected readonly visible = computed(() => {
    const out: VisibleNode[] = [];
    const walk = (nodes: readonly TreeNode[], depth: number, parent: string | null): void => {
      for (const node of nodes) {
        out.push({ node, depth, parent });
        if (node.children && !this.collapsedIds().has(node.id))
          walk(node.children, depth + 1, node.id);
      }
    };
    walk(this.nodes(), 0, null);
    return out;
  });

  protected readonly focusId = computed(
    () => this.focused() ?? this.selected() ?? this.visible()[0]?.node.id ?? null,
  );

  private readonly index = computed(() => new DropIndex(this.nodes()));

  private readonly accountIds = computed<ReadonlySet<string>>(() => {
    const out = new Set<string>();
    const walk = (nodes: readonly TreeNode[]): void =>
      nodes.forEach((n) => {
        if (n.account) out.add(n.id);
        walk(n.children ?? []);
      });
    walk(this.nodes());
    return out;
  });

  /** The move the pointer is over right now, if it is allowed. */
  private readonly target = computed<TreeMove | null>(() => {
    const id = this.dragId();
    const over = this.over();
    if (!id || !over) return null;
    const move = this.index().resolve(id, over.id, over.zone);
    return move && this.canDrop()(move, over) ? move : null;
  });

  /** While dragging: the dragged folder's subtree and rows where nothing can be dropped. */
  protected readonly noDrop = computed<ReadonlySet<string>>(() => {
    const id = this.dragId();
    if (!id) return new Set();
    const index = this.index();
    const own = index.subtree(id);
    const zones: DropZone[] = ['before', 'into', 'after'];
    const blocked = new Set(own);
    for (const { node } of this.visible()) {
      if (own.has(node.id)) continue;
      const open = zones.some((z) => {
        const move = index.resolve(id, node.id, z);
        return move !== null && this.canDrop()(move, { id: node.id, zone: z });
      });
      if (!open) blocked.add(node.id);
    }
    return blocked;
  });

  protected readonly tagLabel = (tag: { readonly key: string; readonly value: string }): string => {
    const text = `${tag.key}=${tag.value}`;
    return $localize`:@@tree.tagFilterLabel:Filter by the tag ${text}:tag:`;
  };

  /** Opens every folder, e.g. when a filter shows the way to its matches. */
  expandAll(): void {
    this.collapsedIds.set(new Set());
  }

  protected labelId(id: string): string {
    return `tree-label-${id}`;
  }

  /** Moves the focus to a row, e.g. back to it after a dialog opened from its menu closed. */
  focusRow(id: string): void {
    if (!this.visible().some((v) => v.node.id === id)) return;
    this.focused.set(id);
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`.tree-item[data-id="${id}"]`)?.focus(),
    );
  }

  private openActions(event: KeyboardEvent): void {
    (event.currentTarget as HTMLElement).querySelector<HTMLElement>('.tree-action')?.click();
  }

  protected isCollapsed(node: TreeNode): boolean {
    return this.collapsedIds().has(node.id);
  }

  /** Opens a folder, e.g. after something was added into it. */
  expand(id: string): void {
    this.collapsedIds.update((ids) => {
      if (!ids.has(id)) return ids;
      const next = new Set(ids);
      next.delete(id);
      return next;
    });
  }

  /** The folders below a node (accounts are not counted). */
  protected below(node: TreeNode): number {
    const accounts = this.accountIds();
    return [...this.index().subtree(node.id)].filter((id) => !accounts.has(id)).length - 1;
  }

  protected tone(node: TreeNode): string | null {
    return node.iconTone ? `var(--${node.iconTone === 'warn' ? 'warn' : 'accent-2'})` : null;
  }

  protected mark(id: string): DropZone | null {
    const over = this.over();
    return over?.id === id && this.target() ? over.zone : null;
  }

  protected dragMoved(event: CdkDragMove<string>): void {
    const { x, y } = event.pointerPosition;
    const row = document
      .elementsFromPoint(x, y)
      .find((e): e is HTMLElement => e instanceof HTMLElement && e.matches('.tree-item[data-id]'));
    if (!row || !this.host.nativeElement.contains(row)) {
      this.over.set(null);
      return;
    }
    const box = row.getBoundingClientRect();
    const id = row.dataset['id'] ?? '';
    const open = !this.collapsedIds().has(id);
    this.over.set(this.index().effective(id, zoneAt(y - box.top, box.height), open));
  }

  protected dragEnded(_: CdkDragEnd<string>): void {
    const move = this.target();
    this.dragId.set(null);
    this.over.set(null);
    this.justDragged = true;
    setTimeout(() => (this.justDragged = false), 50);
    if (!move) return;
    if (move.parent) this.expand(move.parent);
    this.move.emit(move);
  }

  protected activate(node: TreeNode, event: MouseEvent): void {
    if (this.justDragged) return;
    this.select(node);
    this.toggle(node);
    if ((event.target as HTMLElement).closest('a, button')) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    this.open(node);
  }

  /** A leaf with a page opens it; folders only expand and collapse. */
  private open(node: TreeNode): void {
    if (node.link && !node.children?.length)
      void this.router.navigate(
        [...node.link],
        ...(node.linkQuery ? [{ queryParams: node.linkQuery }] : []),
      );
  }

  protected hasDetails(node: TreeNode): boolean {
    return !!(
      node.balances?.length ||
      node.worth ||
      (node.account &&
        (node.pills?.length || node.notes?.length || node.tickers || node.tags?.length))
    );
  }

  protected select(node: TreeNode): void {
    this.selected.set(node.id);
    this.focused.set(node.id);
  }

  protected toggle(node: TreeNode): void {
    if (!node.children?.length) return;
    this.collapsedIds.update((ids) => {
      const next = new Set(ids);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return next;
    });
  }

  protected key(event: KeyboardEvent, item: VisibleNode): void {
    if ((event.target as HTMLElement).closest('a, button')) return;
    const list = this.visible();
    const index = list.indexOf(item);
    const go = (target: VisibleNode | undefined): void => {
      if (!target) return;
      this.focused.set(target.node.id);
      const host = (event.target as HTMLElement).parentElement;
      queueMicrotask(() =>
        host?.querySelector<HTMLElement>(`[data-id="${target.node.id}"]`)?.focus(),
      );
    };
    switch (event.key) {
      case 'ArrowDown':
        go(list[index + 1]);
        break;
      case 'ArrowUp':
        go(list[index - 1]);
        break;
      case 'ArrowRight':
        if (this.isCollapsed(item.node)) this.toggle(item.node);
        else go(list[index + 1]?.parent === item.node.id ? list[index + 1] : undefined);
        break;
      case 'ArrowLeft':
        if (item.node.children?.length && !this.isCollapsed(item.node)) this.toggle(item.node);
        else go(list.find((v) => v.node.id === item.parent));
        break;
      case 'ContextMenu':
        this.openActions(event);
        break;
      case 'F10':
        if (!event.shiftKey) return;
        this.openActions(event);
        break;
      case 'Enter':
        this.select(item.node);
        this.open(item.node);
        break;
      case ' ':
        this.select(item.node);
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
