import { Injectable, computed, inject, signal } from '@angular/core';

import { type TagSummary, TagsApi } from '../../api/generated';
import { request } from '../http/api-result';
import type { TagKind } from './tag-filter';
import { mergeTags } from './tag-suggest';

export type TagsStatus = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * The keys and values the wallet uses for some kinds of tagged things, for suggestions and the filter picker. A store
 * belongs to one dialog or screen (it is provided there) and loads each kind once; a failed load leaves that kind
 * empty.
 */
@Injectable()
export class TagsStore {
  private readonly api = inject(TagsApi);
  private readonly requested = new Set<TagKind>();

  private readonly byKind = signal<Readonly<Partial<Record<TagKind, readonly TagSummary[]>>>>({});
  private readonly asked = signal<readonly TagKind[]>([]);

  readonly status = signal<TagsStatus>('idle');
  /** The tags of the kinds asked for last, as one list. */
  readonly list = computed(() => mergeTags(this.asked().map((kind) => this.byKind()[kind] ?? [])));

  /** The tags of one kind (empty until loaded or when the load failed). */
  of(kind: TagKind): readonly TagSummary[] {
    return this.byKind()[kind] ?? [];
  }

  /** Loads the tags of `kinds` unless they are held already; `again` loads them anew. */
  async load(kinds: readonly TagKind[], again = false): Promise<void> {
    this.asked.set(kinds);
    const wanted = kinds.filter((k) => again || !this.requested.has(k));
    if (wanted.length === 0) return;
    wanted.forEach((k) => this.requested.add(k));
    this.status.set('loading');
    const results = await Promise.all(
      wanted.map(async (entity) => [entity, await request(this.api.listTags({ entity }))] as const),
    );
    let failed = false;
    this.byKind.update((held) => {
      const next = { ...held };
      for (const [kind, r] of results) {
        next[kind] = r.ok ? r.value : [];
        failed ||= !r.ok;
      }
      return next;
    });
    this.status.set(failed ? 'failed' : 'ready');
  }
}
