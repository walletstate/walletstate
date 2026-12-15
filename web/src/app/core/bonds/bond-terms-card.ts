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

import type { ApiError, AssetView, BondTerms } from '../../api/generated';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { shortDate } from '../deposits/deposit-text';
import { SessionStore } from '../auth/session';
import type { ApiFailure } from '../http/api-failure';
import { type AmountAsset } from '../format/amount';
import { BondTermsDialog, type BondTermsDialogData } from './bond-terms-dialog';
import type { BondTermsDialogResult } from './bond-terms-dialog';
import { BondTermsStore, type TermsScope } from './bond-terms-store';

interface PaymentRow {
  readonly date: string;
  readonly redemption: boolean;
  readonly amount: string;
}

/** The terms of a payment list: coupons by date, then the redemption on the maturity date. */
export function paymentRows(t: BondTerms): readonly PaymentRow[] {
  const coupons = t.coupons.map((c): PaymentRow => ({ ...c, redemption: false }));
  const redemption: PaymentRow = { date: t.maturesOn, redemption: true, amount: t.faceValue };
  return [...coupons, redemption].sort(
    (a, b) => a.date.localeCompare(b.date) || Number(a.redemption) - Number(b.redemption),
  );
}

/**
 * «Умови облігації» of a `Bond` asset: face value, dates and the payments per unit. `editable` adds the edit action;
 * the scope picks the endpoints (a wallet's, or the administration's for a global bond).
 */
@Component({
  selector: 'ws-bond-terms-card',
  imports: [Amount, Button, ErrorState, SkeletonRows],
  templateUrl: './bond-terms-card.html',
})
export class BondTermsCard {
  readonly asset = input.required<AssetView>();
  readonly scope = input<TermsScope>('wallet');
  readonly editable = input(false);

  private readonly store = inject(BondTermsStore);
  private readonly dialogs = inject(Dialogs);
  private readonly session = inject(SessionStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly terms = signal<BondTerms | null>(null);
  protected readonly faceAsset = signal<AmountAsset | null>(null);
  protected readonly loading = signal(true);
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);
  private asked = 0;

  protected readonly rows = computed(() => {
    const t = this.terms();
    return t ? paymentRows(t) : [];
  });
  protected readonly note = computed(() => {
    if (this.scope() === 'admin')
      return $localize`:@@bond.noteAdmin:The same for every holder · you manage them`;
    return this.asset().scope === 'Global'
      ? $localize`:@@bond.noteGlobal:The same for every holder · managed by an administrator`
      : $localize`:@@bond.noteOwn:Your own bond · only this wallet sees these terms`;
  });
  protected readonly date = shortDate;

  constructor() {
    effect(() => {
      const id = this.asset().id;
      this.scope();
      this.session.session(); // another wallet may see other terms
      untracked(() => void this.load(id));
    });
  }

  protected async load(id = this.asset().id): Promise<void> {
    const turn = ++this.asked;
    this.loading.set(true);
    this.failure.set(null);
    const r = await this.store.get(id, this.scope());
    if (turn !== this.asked) return;
    if (r.ok) {
      this.terms.set(r.value);
      const face = await this.store.asset(r.value.faceAsset);
      if (turn !== this.asked) return;
      this.faceAsset.set(face.ok ? face.value : { ticker: r.value.faceAsset });
    } else if (r.failure.kind === 'api' && r.failure.body.error === 'BondTermsNotFound') {
      this.terms.set(null);
    } else {
      this.failure.set(r.failure);
    }
    this.loading.set(false);
  }

  protected edit(): void {
    const data: BondTermsDialogData = {
      asset: this.asset(),
      scope: this.scope(),
      terms: this.terms(),
    };
    this.dialogs
      .open<BondTermsDialogResult, BondTermsDialogData>(BondTermsDialog, data)
      .closed.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.load());
  }
}
