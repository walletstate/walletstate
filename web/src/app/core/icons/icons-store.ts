import { Injectable, type Signal, computed, inject, signal } from '@angular/core';

import {
  type ApiError,
  IconsApi,
  type EditIconError,
  type IconPurpose,
  type IconUploadBody,
  type IconView,
  type UploadIconError,
  type ValidationFailedError,
  type WalletId,
} from '../../api/generated';
import { errorMessages } from '../errors/messages';
import { errorText } from '../errors/error-text';
import type { ApiFailure } from '../http/api-failure';
import { type ApiResult, request } from '../http/api-result';
import { badFileText, badKeywordsText, groupIcons, iconType } from './icon-text';

export type IconsStatus = 'loading' | 'ready' | 'failed';

/** A picture chosen in the picker, with the keywords typed for it; the purpose is the form's. */
export interface IconUpload {
  readonly file: File;
  readonly purpose: IconPurpose;
  readonly keywords: readonly string[];
}

export type IconUploadOutcome =
  { readonly ok: true; readonly icon: IconView } | { readonly ok: false; readonly message: string };

/** What the picker asks for besides showing icons; results are texts the picker shows as they are. */
export interface IconActions {
  /** Whether the library is loaded; the picker shows loading and a retry instead of an empty library. */
  readonly status: Signal<IconsStatus>;
  reload(): void;
  upload(request: IconUpload): Promise<IconUploadOutcome>;
  /** The error text, or null when the icon was saved. */
  edit(
    id: string,
    purposes: readonly IconPurpose[],
    keywords: readonly string[],
  ): Promise<string | null>;
}

/** The text a failed upload or edit shows in the picker. */
export function iconFailureText(failure: ApiFailure<ApiError>): string {
  if (failure.kind === 'api') {
    if (failure.body.error === 'ValidationFailed') {
      const fields = (failure.body as unknown as ValidationFailedError).details.fields.map(
        (v) => v.field,
      );
      if (fields.some((f) => f.startsWith('content'))) return badFileText();
      if (fields.some((f) => f.startsWith('keywords'))) return badKeywordsText();
      return errorMessages.ValidationFailed;
    }
    if (failure.body.error === 'IconLimitReached') return errorMessages.IconLimitReached;
  }
  return errorText(failure).message;
}

/** Base64 of the file's bytes, without the data-URL prefix. */
export async function fileBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * The icons visible to the current wallet (global ones first, then its own): loaded once per wallet, grown by
 * uploads and changed by edits. The picker and the rows read it.
 */
@Injectable({ providedIn: 'root' })
export class IconsStore {
  private readonly api = inject(IconsApi);
  private wallet: WalletId | null | undefined;

  readonly list = signal<readonly IconView[]>([]);
  readonly status = signal<IconsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly index = computed(() => new Map(this.list().map((i) => [i.id, i] as const)));

  /** Makes the list belong to `wallet`: loads it the first time and again when another wallet is entered. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet && this.status() !== 'failed') return;
    this.wallet = wallet;
    this.list.set([]);
    this.status.set('loading');
    void this.load();
  }

  of(id: string): IconView | undefined {
    return this.index().get(id);
  }

  /** The icons made for `purpose` that match `search`. */
  byPurpose(purpose: IconPurpose, search = ''): readonly IconView[] {
    return groupIcons(this.list(), purpose, search).matching;
  }

  /** The icons made for other purposes that match `search`. */
  others(purpose: IconPurpose, search = ''): readonly IconView[] {
    return groupIcons(this.list(), purpose, search).others;
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    const wallet = this.wallet;
    const r = await request(this.api.listIcons());
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** A new icon joins the list; an existing one (a `200`) is already there, and the list keeps it as it is. */
  async upload(body: IconUploadBody): Promise<ApiResult<IconView, UploadIconError>> {
    const r = await request(this.api.uploadIcon(body));
    if (r.ok && !this.index().has(r.value.id)) this.list.update((l) => [...l, r.value]);
    return r;
  }

  async edit(
    id: string,
    purposes: readonly IconPurpose[],
    keywords: readonly string[],
  ): Promise<ApiResult<IconView, EditIconError>> {
    const r = await request(this.api.editIcon(id, { purposes, keywords }));
    if (r.ok) this.list.update((l) => l.map((i) => (i.id === id ? r.value : i)));
    return r;
  }

  readonly actions: IconActions = {
    status: this.status.asReadonly(),
    reload: () => void this.load(),
    upload: async ({ file, purpose, keywords }) => {
      const r = await this.upload({
        contentType: iconType(file),
        content: await fileBase64(file),
        purposes: [purpose],
        keywords: [...keywords],
      });
      return r.ok
        ? { ok: true, icon: r.value }
        : { ok: false, message: iconFailureText(r.failure) };
    },
    edit: async (id, purposes, keywords) => {
      const r = await this.edit(id, purposes, keywords);
      return r.ok ? null : iconFailureText(r.failure);
    },
  };
}
