import { Directive, type Signal, computed, effect, inject, input, untracked } from '@angular/core';

import type { Tag } from '../../api/generated';
import { tagActiveFilters } from '../../ui/tag-filter/active-filters';
import type { TreeNode } from '../../ui/tree/tree';
import { hasTag, type TagFilterValue } from '../tags/tag-filter';
import { TagRoute, tagFilterOf } from '../tags/tag-route';
import { FolderTreePage } from './folder-tree-page';

/** A tree page whose leaves have tags and can be archived: one tag of the address filters them. */
@Directive()
export abstract class TaggedTreePage<
  L extends { readonly tags: readonly Tag[] },
> extends FolderTreePage<L> {
  private readonly tagRoute = inject(TagRoute);

  /** `?tag=` of the address. */
  readonly tag = input<string>();
  protected readonly filter = tagFilterOf(() => this.tag());
  protected readonly activeFilters = computed(() => tagActiveFilters(this.filter()));

  protected abstract readonly nodes: Signal<readonly TreeNode[]>;

  protected readonly archivedHint = $localize`:@@tagFilter.archivedHint:Matches in the archive show with “Show archived”.`;
  protected readonly canDrag = computed(() => this.draggable() && !this.filter());

  constructor() {
    super();
    effect(() => {
      if (this.filter()) untracked(() => setTimeout(() => this.tree()?.expandAll()));
    });
  }

  /** Nothing is shown without a filter, but something is archived. */
  protected get archivedOnly(): boolean {
    return !this.filter() && this.nodes().length === 0 && this.tab().leaves.length > 0;
  }

  /** A filter shows nothing, but archived leaves have the tag. */
  protected get archivedMatches(): boolean {
    const f = this.filter();
    const tab = this.tab();
    return (
      !!f &&
      this.nodes().length === 0 &&
      tab.leaves.some((l) => hasTag(l.tags, f) && tab.isHidden(l))
    );
  }

  protected setFilter(filter: TagFilterValue | null): void {
    this.tagRoute.set(filter);
  }

  protected applyTag(tag: { readonly key: string; readonly value: string }): void {
    this.tagRoute.set({ key: tag.key, value: tag.value });
  }
}
