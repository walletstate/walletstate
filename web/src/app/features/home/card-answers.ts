import { signal } from '@angular/core';

import type { ApiError } from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import type { ApiResult } from '../../core/http/api-result';

export type Answer<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly value: T }
  | { readonly status: 'failed'; readonly failure: ApiFailure<ApiError> };

/**
 * The answers of one kind of question, one per key, shared by the cards that ask it: asked once while a card shows it,
 * asked again when entries were written (answers nobody shows are dropped instead), and an older answer never replaces
 * a newer one.
 */
export class Answers<Q, T> {
  private readonly all = signal<ReadonlyMap<string, Answer<T>>>(new Map());
  private readonly questions = new Map<string, Q>();
  private readonly watchers = new Map<string, number>();
  private readonly latest = new Map<string, number>();
  private turn = 0;
  private generation = 0;

  constructor(private readonly ask: (question: Q) => Promise<ApiResult<T, ApiError>>) {}

  get(key: string): Answer<T> | undefined {
    return this.all().get(key);
  }

  /** The ready values, for what is derived from all of them. */
  values(): readonly T[] {
    return [...this.all().values()].flatMap((a) => (a.status === 'ready' ? [a.value] : []));
  }

  /** Asks unless asked already; the returned call says the card no longer shows the answer. */
  watch(key: string, question: Q): () => void {
    this.watchers.set(key, (this.watchers.get(key) ?? 0) + 1);
    if (!this.all().has(key)) {
      this.questions.set(key, question);
      void this.fetch(key);
    }
    return () => this.watchers.set(key, Math.max(0, (this.watchers.get(key) ?? 0) - 1));
  }

  /** After a write: the shown answers are asked again and keep their old value until the new one comes. */
  refresh(): void {
    for (const key of [...this.all().keys()]) {
      if ((this.watchers.get(key) ?? 0) > 0) void this.fetch(key);
      else this.drop(key);
    }
  }

  /** Asks again what failed. */
  retry(): void {
    for (const [key, answer] of this.all())
      if (answer.status === 'failed' && (this.watchers.get(key) ?? 0) > 0) void this.fetch(key);
  }

  clear(): void {
    this.generation++;
    this.latest.clear();
    this.questions.clear();
    this.all.set(new Map());
  }

  private drop(key: string): void {
    this.questions.delete(key);
    this.latest.delete(key);
    this.all.update((m) => new Map([...m].filter(([k]) => k !== key)));
  }

  private put(key: string, answer: Answer<T>): void {
    this.all.update((m) => new Map(m).set(key, answer));
  }

  private async fetch(key: string): Promise<void> {
    const question = this.questions.get(key);
    if (question === undefined) return;
    const generation = this.generation;
    const turn = ++this.turn;
    this.latest.set(key, turn);
    if (this.all().get(key)?.status !== 'ready') this.put(key, { status: 'loading' });
    const r = await this.ask(question);
    if (generation !== this.generation || this.latest.get(key) !== turn) return;
    if (!this.questions.has(key)) return;
    this.put(
      key,
      r.ok ? { status: 'ready', value: r.value } : { status: 'failed', failure: r.failure },
    );
  }
}
