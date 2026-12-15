import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import type { ApiError, AssetId, AssetView, Distributions } from '../../api/generated';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { SessionStore } from '../auth/session';
import { shortDate } from '../deposits/deposit-text';
import type { AmountAsset } from '../format/amount';
import type { ApiFailure } from '../http/api-failure';
import { newestFirst } from './distribution-form';
import {
  DistributionsDialog,
  type DistributionsDialogData,
  type DistributionsDialogResult,
} from './distributions-dialog';
import { DistributionsStore, type DistributionsScope } from './distributions-store';
import { frequencyText } from './frequency';

/** Announced payments shown before «Показати ще». */
const Shown = 4;

/**
 * «Виплати» of a `Fund` or `Stock` asset: the frequency and the announced payments per unit, newest first.
 * `editable` adds «Виплати…»; the scope picks the endpoints (a wallet's, or the administration's for a global asset).
 */
@Component({
  selector: 'ws-distributions-card',
  imports: [Amount, Button, ErrorState, SkeletonRows],
  templateUrl: './distributions-card.html',
})
export class DistributionsCard {
  readonly asset = input.required<AssetView>();
  readonly scope = input<DistributionsScope>('wallet');
  readonly editable = input(false);

  private readonly store = inject(DistributionsStore);
  private readonly dialogs = inject(Dialogs);
  private readonly session = inject(SessionStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly distributions = signal<Distributions | null>(null);
  protected readonly assets = signal<ReadonlyMap<AssetId, AmountAsset>>(new Map());
  protected readonly loading = signal(true);
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly showAll = signal(false);
  private asked = 0;

  private readonly sorted = computed(() => newestFirst(this.distributions()?.payments ?? []));
  protected readonly shown = computed(() =>
    this.showAll() ? this.sorted() : this.sorted().slice(0, Shown),
  );
  protected readonly hidden = computed(() => this.sorted().length - this.shown().length);
  protected readonly last = computed(() => this.sorted()[0]);
  protected readonly first = computed(() => this.sorted().at(-1));
  protected readonly count = computed(() => this.sorted().length);
  protected readonly note = computed(() => {
    if (this.scope() === 'admin')
      return $localize`:@@distribution.noteAdmin:The same for every holder · you manage them`;
    return this.asset().scope === 'Global'
      ? $localize`:@@distribution.noteGlobal:The same for every holder · managed by an administrator`
      : $localize`:@@distribution.noteOwn:Your own asset · only this wallet sees these payments`;
  });
  protected readonly date = shortDate;
  protected readonly frequencyText = frequencyText;

  constructor() {
    effect(() => {
      const id = this.asset().id;
      this.scope();
      this.session.session(); // another wallet may see other payments
      untracked(() => void this.load(id));
    });
  }

  protected amountAsset(id: AssetId): AmountAsset {
    return this.assets().get(id) ?? { ticker: id };
  }

  protected async load(id = this.asset().id): Promise<void> {
    const turn = ++this.asked;
    this.loading.set(true);
    this.failure.set(null);
    this.showAll.set(false);
    const r = await this.store.get(id, this.scope());
    if (turn !== this.asked) return;
    if (r.ok) {
      const ids = [...new Set(r.value.payments.map((p) => p.asset))];
      const found = await Promise.all(ids.map((a) => this.store.asset(a)));
      if (turn !== this.asked) return;
      this.assets.set(
        new Map(ids.map((a, i) => [a, found[i]?.ok ? found[i].value : { ticker: a }] as const)),
      );
      this.distributions.set(r.value);
    } else if (r.failure.kind === 'api' && r.failure.body.error === 'DistributionsNotFound') {
      this.distributions.set(null);
    } else {
      this.failure.set(r.failure);
    }
    this.loading.set(false);
  }

  protected edit(): void {
    const data: DistributionsDialogData = {
      asset: this.asset(),
      scope: this.scope(),
      distributions: this.distributions(),
    };
    this.dialogs
      .open<DistributionsDialogResult, DistributionsDialogData>(DistributionsDialog, data)
      .closed.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.load());
  }
}
