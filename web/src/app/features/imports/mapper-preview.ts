import { Component, computed, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, debounceTime, switchMap } from 'rxjs';

import {
  type AccountId,
  type AssetId,
  type EntryKind,
  ImportsApi,
  type MapperBody,
  type MapperPreview as Preview,
  type MapperSampleUnreadable,
  type PreviewRow,
  type ValidationFailedError,
} from '../../api/generated';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { kindName } from '../../core/entries/entry-labels';
import { shortDateTimeOf } from '../../core/entries/entry-time';
import { errorText } from '../../core/errors/error-text';
import { ruleText } from '../../core/errors/rule-text';
import { type ApiFailure } from '../../core/http/api-failure';
import { apiResult } from '../../core/http/api-result';
import { Wallets } from '../../core/wallet/wallets';
import { Amount } from '../../ui/amount/amount';
import { Pill } from '../../ui/pill/pill';
import { problemText, reasonText, skipText } from './outcome-text';

/** The pause after the last change before the sample is tried again. */
export const PreviewDelay = 400;

interface PostingLine {
  readonly account: AccountId;
  readonly name: string;
  readonly asset: AssetId;
  readonly amount: string;
  readonly unsorted: boolean;
}

interface Line {
  readonly index: number;
  readonly when: string | null;
  readonly title: string;
  readonly kind: string | null;
  readonly postings: readonly PostingLine[];
  readonly problems: readonly string[];
  readonly skipped: string | null;
  readonly hint: string | null;
  readonly meta: string;
  readonly extract: readonly string[];
}

/**
 * «Перевірка на зразку»: the sample pasted by the person, and the mapper as it is being edited tried on it. The preview
 * runs shortly after the last change while the sample has text; the latest answer wins, and nothing here stops saving.
 */
@Component({
  selector: 'ws-mapper-preview',
  imports: [Amount, Pill],
  templateUrl: './mapper-preview.html',
  styles: `
    .pv-row {
      padding: var(--sp-3) var(--sp-4);
      border-bottom: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .pv-row:last-child {
      border-bottom: 0;
    }
    .pv-head {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
      font-size: 13px;
    }
    .pv-post {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 2px var(--sp-3);
      font-size: 13.5px;
    }
    .pv-post .amount {
      text-align: right;
    }
    .pv-sample {
      height: 196px;
      font-size: 12px;
      line-height: 1.45;
      resize: vertical;
    }
    .pv-summary {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
      align-items: center;
      font-size: 13px;
    }
    .pv-error {
      text-align: left;
      padding: var(--sp-4);
      border-radius: var(--r-sm);
      background: var(--neg-soft);
      color: var(--text);
    }
    .pv-error b {
      color: var(--neg);
    }
    .pv-title {
      font-weight: 600;
    }
    .pv-error p {
      margin: 6px 0 0;
      font-size: 13px;
    }
    .pv-body {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      padding-bottom: var(--sp-3);
    }
  `,
})
export class MapperPreview {
  /** The mapper as edited. */
  readonly mapper = input.required<MapperBody>();
  /** The sample the person pasted. */
  readonly sample = model('');
  /** The name of the lookup that finds the account, for the hint under a row whose account is not found. */
  readonly accountLookup = input<string | null>(null);

  private readonly api = inject(ImportsApi);
  private readonly accounts = inject(EntryLookups);
  private readonly wallets = inject(Wallets);

  protected readonly busy = signal(false);
  private readonly answer = signal<
    | { readonly ok: true; readonly preview: Preview }
    | { readonly ok: false; readonly failure: ApiFailure }
    | null
  >(null);

  private readonly request = computed(() =>
    this.sample().trim() === '' ? null : { mapper: this.mapper(), sample: this.sample() },
  );

  protected readonly preview = computed(() => {
    const a = this.answer();
    return a?.ok ? a.preview : null;
  });
  protected readonly failure = computed(() => {
    const a = this.answer();
    return a && !a.ok ? a.failure : null;
  });

  /** The reason the sample cannot be read, when that is what failed. */
  protected readonly unreadable = computed(() => {
    const f = this.failure();
    return f?.kind === 'api' && f.body.error === 'MapperSampleUnreadable'
      ? (f.body.details as MapperSampleUnreadable).reason
      : null;
  });

  /** What is missing in the mapper, when the server cannot yet try it. */
  protected readonly incomplete = computed(() => {
    const f = this.failure();
    if (f?.kind !== 'api' || f.body.error !== 'ValidationFailed') return null;
    return (f.body as unknown as ValidationFailedError).details.fields
      .filter((v) => v.field !== 'sample')
      .slice(0, 3)
      .map((v) => ({ field: v.field.replace(/^mapper\./, ''), text: ruleText(v.rule) }));
  });

  /** Another failure of the preview call, in words. */
  protected readonly otherFailure = computed(() => {
    const f = this.failure();
    return f && this.unreadable() === null && this.incomplete() === null
      ? errorText(f).message
      : null;
  });

  protected readonly lines = computed<readonly Line[]>(() =>
    (this.preview()?.rows ?? []).map((row) => this.line(row)),
  );

  protected readonly counts = computed(() => {
    const lines = this.lines();
    return {
      drafts: lines.filter((l) => l.skipped === null).length,
      skipped: lines.filter((l) => l.skipped !== null).length,
      problems: lines.filter((l) => l.problems.length > 0 || l.extract.length > 0).length,
    };
  });

  constructor() {
    toObservable(this.request)
      .pipe(
        debounceTime(PreviewDelay),
        switchMap((req) => {
          if (!req) {
            this.busy.set(false);
            this.answer.set(null);
            return EMPTY;
          }
          this.busy.set(true);
          return apiResult(this.api.previewMapper(req));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((r) => {
        this.busy.set(false);
        this.answer.set(r.ok ? { ok: true, preview: r.value } : { ok: false, failure: r.failure });
      });
  }

  private line(row: PreviewRow): Line {
    const extract = row.problems.map(
      (p) =>
        $localize`:@@preview.fieldProblem:Field ${p.field}:field:: ${reasonText(p.reason)}:reason:`,
    );
    const field = (name: string) => row.fields.find((f) => f.name === name)?.value ?? null;
    if (row.outcome.kind === 'Skipped') {
      const { text, hint } = skipText(row.outcome.reason, this.accountLookup());
      const bound = this.mapper().bindings.description;
      const title = (bound ? field(bound) : null) ?? '—';
      return {
        index: row.index + 1,
        when: null,
        title,
        kind: null,
        postings: [],
        problems: [],
        skipped: text,
        hint,
        meta: '',
        extract: [],
      };
    }
    const { draft, problems } = row.outcome;
    const zone = this.wallets.zone();
    const unsorted = this.accounts.accounts().find((a) => a.role === 'Unsorted')?.id;
    return {
      index: row.index + 1,
      when: shortDateTimeOf(draft.datetime, zone),
      title: draft.description ?? '—',
      kind: kindName(draft.kind as EntryKind),
      postings: draft.postings.map((p) => ({
        account: p.account,
        name: this.accounts.nameOf(p.account),
        asset: p.asset,
        amount: p.amount,
        unsorted: p.account === unsorted,
      })),
      problems: problems.map((p) => problemText(p, this.accounts)),
      skipped: null,
      hint: null,
      meta: draft.tags.map((t) => `${t.key}=${t.value}`).join(' · '),
      extract,
    };
  }

  protected assetOf(id: AssetId) {
    return this.accounts.assetOf(id);
  }
}
