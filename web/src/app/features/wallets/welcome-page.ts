import { Component, computed, inject } from '@angular/core';
import { FormField, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';

import { SessionStore } from '../../core/auth/session';
import { SignInRedirect } from '../../core/auth/sign-in-redirect';
import { serverErrors } from '../../core/errors/server-errors';
import { Wallets } from '../../core/wallet/wallets';
import { Brand } from '../../ui/brand/brand';
import { Button } from '../../ui/button/button';
import { Field, Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { walletNameForm } from './wallet-name-form';

/** First run: a signed-in user without wallets creates one. */
@Component({
  selector: 'ws-welcome-page',
  imports: [Brand, Button, Field, FormField, Icon, Input, RouterLink],
  templateUrl: './welcome-page.html',
  host: { class: 'auth-page' },
})
export class WelcomePage {
  private readonly session = inject(SessionStore);
  private readonly wallets = inject(Wallets);
  private readonly router = inject(Router);
  private readonly signIn = inject(SignInRedirect);

  protected readonly displayName = computed(() => this.session.user()?.displayName ?? '');
  protected readonly form = walletNameForm();

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await this.wallets.create(this.form.name().value());
      if (!r.ok) return serverErrors(r.failure, { fields: { name: this.form.name } });
      await this.router.navigateByUrl('/home');
      return undefined;
    });
  }

  protected signOut(): Promise<void> {
    return this.signIn.signOut();
  }
}
