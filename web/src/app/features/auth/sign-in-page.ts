import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import type { SignIn } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { returnTarget, safeReturn } from '../../core/auth/sign-in-redirect';
import { serverErrors } from '../../core/errors/server-errors';
import { Brand } from '../../ui/brand/brand';
import { Button } from '../../ui/button/button';
import { Checkbox } from '../../ui/checkbox/checkbox';
import { Field, Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';

@Component({
  selector: 'ws-sign-in-page',
  imports: [Brand, Button, Checkbox, Field, FormField, Icon, Input, RouterLink],
  templateUrl: './sign-in-page.html',
  host: { class: 'auth-page' },
})
export class SignInPage {
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Where the visitor was going; kept for the link to registration. */
  protected readonly returnTo = returnTarget(this.route.snapshot.queryParamMap.get('return'));

  protected readonly rememberMeDays = computed(
    () => this.session.options()?.rememberMeDays ?? null,
  );
  protected readonly model = signal<SignIn>({ username: '', password: '', rememberMe: false });
  protected readonly form = form(this.model, (p) => {
    required(p.username, {
      message: $localize`:@@signIn.usernameRequired:Enter your username.`,
    });
    required(p.password, { message: $localize`:@@signIn.passwordRequired:Enter your password.` });
  });

  constructor() {
    void this.session.loadOptions();
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async signIn(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await this.session.signIn(this.model());
      if (!r.ok) return serverErrors(r.failure);
      await this.router.navigateByUrl(safeReturn(this.returnTo));
      return undefined;
    });
  }
}
