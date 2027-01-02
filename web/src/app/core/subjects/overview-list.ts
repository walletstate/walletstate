import { computed, effect, inject, untracked } from '@angular/core';

import type { SubjectId, SubjectView } from '../../api/generated';
import { EntriesStore } from '../entries/entries-store';
import { WalletList } from '../wallet/wallet-data';

/**
 * The overviews of subjects that hold money (deposits, holdings). They load again after every entry write; when that
 * fails, `failure` says why, and a list that was loaded before stays with the status `ready`.
 */
export abstract class OverviewList<
  T extends { readonly subject: SubjectView },
> extends WalletList<T> {
  private readonly entries = inject(EntriesStore);
  private asked = 0;

  readonly index = computed(() => new Map(this.list().map((o) => [o.subject.id, o] as const)));
  /** The ones that are not archived. */
  readonly active = computed(() => this.list().filter((o) => o.subject.isActive));

  constructor() {
    super();
    let seen = this.entries.written();
    effect(() => {
      const written = this.entries.written();
      untracked(() => {
        if (written === seen) return;
        seen = written;
        if (this.wallet !== undefined) void this.reload();
      });
    });
  }

  of(id: SubjectId): T | undefined {
    return this.index().get(id);
  }

  override async reload(): Promise<void> {
    const wallet = this.wallet;
    const turn = ++this.asked;
    const r = await this.fetch();
    if (wallet !== this.wallet || turn !== this.asked) return;
    if (r.ok) {
      this.hold(r.value);
      this.failure.set(null);
    } else {
      this.failure.set(r.failure);
      if (this.status() !== 'ready') this.status.set('failed');
    }
  }
}
