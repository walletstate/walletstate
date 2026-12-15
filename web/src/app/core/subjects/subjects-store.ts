import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type ApiError,
  type CreateSubjectBody,
  type CreateSubjectError,
  type FolderId,
  type MoveSubjectError,
  type ReactivateSubjectError,
  type RetireSubjectError,
  type SubjectId,
  SubjectsApi,
  type SubjectView,
  type UpdateSubjectBody,
  type UpdateSubjectError,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { type ApiResult, request } from '../http/api-result';
import { placed } from './subject-order';

export type SubjectsStatus = 'loading' | 'ready' | 'failed';

/** The subjects of the current wallet (retired ones included): loads them, applies changes and heals a stale list. */
@Injectable({ providedIn: 'root' })
export class SubjectsStore {
  private readonly api = inject(SubjectsApi);
  private wallet: WalletId | null | undefined;
  private moves = 0;
  private pending = 0;

  readonly list = signal<readonly SubjectView[]>([]);
  readonly status = signal<SubjectsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly index = computed(() => new Map(this.list().map((s) => [s.id, s] as const)));

  /** Makes the list belong to `wallet`: loads it the first time and again when another wallet is entered. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) return;
    this.wallet = wallet;
    this.list.set([]);
    this.status.set('loading');
    void this.load();
  }

  of(id: SubjectId): SubjectView | undefined {
    return this.index().get(id);
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads the list again without showing a loading state. */
  async reload(): Promise<void> {
    const wallet = this.wallet;
    const r = await request(this.api.listSubjects());
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  async create(body: CreateSubjectBody): Promise<ApiResult<SubjectView, CreateSubjectError>> {
    const r = await request(this.api.createSubject(body));
    if (r.ok) this.list.update((l) => [...l, r.value]);
    else await this.heal(r.failure);
    return r;
  }

  async update(
    id: SubjectId,
    body: UpdateSubjectBody,
  ): Promise<ApiResult<SubjectView, UpdateSubjectError>> {
    const r = await request(this.api.updateSubject(id, body));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure);
    return r;
  }

  /**
   * Shows the move at once. When the server refuses, the list goes back to how it was, unless other moves
   * overlapped (their results are mixed into that snapshot), and it is reloaded to match the server.
   */
  async move(
    id: SubjectId,
    folder: FolderId | null,
    index: number,
  ): Promise<ApiResult<SubjectView, MoveSubjectError>> {
    const before = this.list();
    const subject = before.find((s) => s.id === id);
    const turn = ++this.moves;
    this.pending++;
    if (subject) this.list.set(placed(before, subject, folder, index));
    const r = await request(this.api.moveSubject(id, { folder, index }));
    this.pending--;
    if (!r.ok) {
      if (this.pending === 0 && this.moves === turn) this.list.set(before);
      await this.reload();
    }
    return r;
  }

  async retire(id: SubjectId): Promise<ApiResult<SubjectView, RetireSubjectError>> {
    const r = await request(this.api.retireSubject(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure);
    return r;
  }

  async reactivate(id: SubjectId): Promise<ApiResult<SubjectView, ReactivateSubjectError>> {
    const r = await request(this.api.reactivateSubject(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure);
    return r;
  }

  private replace(subject: SubjectView): void {
    this.list.update((l) => l.map((s) => (s.id === subject.id ? subject : s)));
  }

  /** After a 404 or 409 the screen is probably out of date, so the list is loaded again. */
  private async heal(failure: ApiFailure<ApiError>): Promise<void> {
    if (failure.kind !== 'api') return;
    if (failure.status !== 404 && failure.status !== 409) return;
    if (
      failure.body.error === 'SubjectNameTaken' ||
      failure.body.error === 'SubjectLinkNotFound' ||
      failure.body.error === 'IconNotFound'
    )
      return;
    await this.reload();
  }
}
