import { Injectable, computed, inject } from '@angular/core';

import {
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
import { type ApiResult, request } from '../http/api-result';
import { placed } from './subject-order';
import { WalletList } from '../wallet/wallet-data';

/** Codes after which nothing changed on the server, so there is no reason to load the list again. */
const unchanged: readonly string[] = ['SubjectNameTaken', 'SubjectLinkNotFound', 'IconNotFound'];

/** The subjects of the current wallet (retired ones included): loads them, applies changes and heals a stale list. */
@Injectable({ providedIn: 'root' })
export class SubjectsStore extends WalletList<SubjectView> {
  private readonly api = inject(SubjectsApi);

  readonly index = computed(() => new Map(this.list().map((s) => [s.id, s] as const)));

  protected fetch() {
    return request(this.api.listSubjects());
  }

  /** Loads the first time and when another wallet is entered. */
  override enter(wallet: WalletId | null): void {
    if (wallet !== this.wallet) super.enter(wallet);
  }

  of(id: SubjectId): SubjectView | undefined {
    return this.index().get(id);
  }

  async create(body: CreateSubjectBody): Promise<ApiResult<SubjectView, CreateSubjectError>> {
    const r = await request(this.api.createSubject(body));
    if (r.ok) this.list.update((l) => [...l, r.value]);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async update(
    id: SubjectId,
    body: UpdateSubjectBody,
  ): Promise<ApiResult<SubjectView, UpdateSubjectError>> {
    const r = await request(this.api.updateSubject(id, body));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async move(
    id: SubjectId,
    folder: FolderId | null,
    index: number,
  ): Promise<ApiResult<SubjectView, MoveSubjectError>> {
    const before = this.list();
    const subject = before.find((s) => s.id === id);
    return this.moved(subject ? placed(before, subject, folder, index) : before, () =>
      request(this.api.moveSubject(id, { folder, index })),
    );
  }

  async retire(id: SubjectId): Promise<ApiResult<SubjectView, RetireSubjectError>> {
    const r = await request(this.api.retireSubject(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async reactivate(id: SubjectId): Promise<ApiResult<SubjectView, ReactivateSubjectError>> {
    const r = await request(this.api.reactivateSubject(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  private replace(subject: SubjectView): void {
    this.list.update((l) => l.map((s) => (s.id === subject.id ? subject : s)));
  }
}
