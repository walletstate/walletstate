import { Component, inject } from '@angular/core';
import { FormField, submit } from '@angular/forms/signals';
import { Router } from '@angular/router';

import { serverErrors } from '../../core/errors/server-errors';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input } from '../../ui/field/field';
import { Toasts } from '../../ui/toast/toast';
import { walletNameForm } from './wallet-name-form';

@Component({
  selector: 'ws-create-wallet-dialog',
  imports: [Button, DialogLayout, Field, FormField, Input],
  template: `
    <form (submit)="create($event)" novalidate>
      <ws-dialog i18n-heading="@@wallet.newHeading" heading="New wallet">
        <ws-field
          i18n-label="@@wallet.name"
          label="Wallet name"
          for="new-wallet-name"
          [field]="form.name"
        >
          <input
            wsInput
            id="new-wallet-name"
            i18n-placeholder="@@wallet.namePlaceholder"
            placeholder="e.g. Business"
            [formField]="form.name"
            [wsInvalid]="form.name().touched() && form.name().invalid()"
          />
        </ws-field>
        <p class="field-hint" i18n="@@wallet.newHint">
          You will be its owner, and the app switches to the new wallet right away.
        </p>
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.cancel"
        >
          Cancel
        </button>
        <button
          dialogActions
          wsButton="primary"
          type="submit"
          [disabled]="form().submitting()"
          i18n="@@wallet.createShort"
        >
          Create
        </button>
      </ws-dialog>
    </form>
  `,
})
export class CreateWalletDialog {
  protected readonly ref = inject(DialogRef);
  private readonly wallets = inject(Wallets);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  protected readonly form = walletNameForm();

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await this.wallets.create(this.form.name().value());
      if (!r.ok) return serverErrors(r.failure, { fields: { name: this.form.name } });
      this.ref.close();
      const name = r.value.name;
      this.toasts.show('ok', $localize`:@@wallet.created:Wallet “${name}:name:” created`);
      await this.router.navigateByUrl('/home');
      return undefined;
    });
  }
}
