import { Injectable, type Signal, computed, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';

import { type TagFilterValue, parseTagFilter, tagFilterText } from './tag-filter';

/** Writes the tag filter into the address (`?tag=key` or `?tag=key=value`); screens read it as their `tag` input. */
@Injectable({ providedIn: 'root' })
export class TagRoute {
  private readonly router = inject(Router);

  /** Sets or clears the filter of the screen that is open. */
  set(filter: TagFilterValue | null, replace = false): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: { tag: filter ? tagFilterText(filter) : null },
      queryParamsHandling: 'merge',
    });
  }

  /** Opens a screen filtered by a tag. */
  open(path: readonly string[], filter: TagFilterValue): void {
    void this.router.navigate([...path], { queryParams: { tag: tagFilterText(filter) } });
  }
}

/**
 * The filter a screen reads from its `tag` input. A `?tag=` that is no valid filter is dropped from the address, not
 * read as a wider one. Call it where the screen's fields are made.
 */
export function tagFilterOf(tag: () => string | undefined): Signal<TagFilterValue | null> {
  const route = inject(TagRoute);
  const filter = computed(() => parseTagFilter(tag()));
  effect(() => {
    if (tag() && !filter()) untracked(() => route.set(null, true));
  });
  return filter;
}
