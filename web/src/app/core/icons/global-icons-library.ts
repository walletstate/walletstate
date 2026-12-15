import { Injectable, computed, inject, signal } from '@angular/core';

import { AdminApi, type ApiError, type IconView } from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { request } from '../http/api-result';
import { type IconActions, fileBase64, iconFailureText } from './icons-store';
import { iconType } from './icon-text';

/**
 * The global icons through the admin route, for a picker that works without a wallet (the global asset dialog).
 * One instance per dialog: it loads on creation and grows by uploads.
 */
@Injectable()
export class GlobalIconsLibrary {
  private readonly api = inject(AdminApi);

  readonly list = signal<readonly IconView[]>([]);
  readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  private readonly index = computed(() => new Map(this.list().map((i) => [i.id, i] as const)));

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    const r = await request(this.api.listGlobalIcons());
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  readonly actions: IconActions = {
    status: this.status.asReadonly(),
    reload: () => void this.load(),
    upload: async ({ file, purpose, keywords }) => {
      const r = await request(
        this.api.uploadGlobalIcon({
          contentType: iconType(file),
          content: await fileBase64(file),
          purposes: [purpose],
          keywords: [...keywords],
        }),
      );
      if (!r.ok) return { ok: false, message: iconFailureText(r.failure) };
      if (!this.index().has(r.value.id)) this.list.update((l) => [...l, r.value]);
      return { ok: true, icon: r.value };
    },
    edit: async (id, purposes, keywords) => {
      const r = await request(this.api.editGlobalIcon(id, { purposes, keywords }));
      if (!r.ok) return iconFailureText(r.failure);
      this.list.update((l) => l.map((i) => (i.id === id ? r.value : i)));
      return null;
    },
  };
}
