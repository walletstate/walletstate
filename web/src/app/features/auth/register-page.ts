import { Component, inject, signal } from '@angular/core';
import { FormField, form, minLength, required, submit, validate } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import type { Register } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { returnTarget, safeReturn } from '../../core/auth/sign-in-redirect';
import { serverErrors } from '../../core/errors/server-errors';
import { Brand } from '../../ui/brand/brand';
import { Button } from '../../ui/button/button';
import { Field, Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { Empty } from '../../ui/states/states';

@Component({
  selector: 'ws-register-page',
  imports: [Brand, Button, Empty, Field, FormField, Icon, Input, RouterLink],
  templateUrl: './register-page.html',
  host: { class: 'auth-page' },
})
export class RegisterPage {
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Where the visitor was going (a join link, say); kept for the link to sign-in. */
  protected readonly returnTo = returnTarget(this.route.snapshot.queryParamMap.get('return'));

  protected readonly closed = signal(false);
  protected readonly closedHeading = $localize`:@@register.closedHeading:Registration closed`;
  protected readonly closedText = $localize`:@@register.closedText:This server does not accept new accounts. Ask whoever set it up.`;

  /** The request plus `repeatPassword`, which only the form checks and never sends. */
  protected readonly model = signal<Register & { repeatPassword: string }>({
    username: '',
    displayName: '',
    password: '',
    repeatPassword: '',
  });
  protected readonly form = form(this.model, (p) => {
    required(p.username, {
      message: $localize`:@@register.usernameRequired:Enter your username.`,
    });
    required(p.displayName, {
      message: $localize`:@@register.displayNameRequired:Enter how others should call you.`,
    });
    minLength(p.password, 8, {
      message: $localize`:@@register.passwordMinLength:The password must have at least 8 characters.`,
    });
    validate(p.repeatPassword, ({ value, valueOf }) =>
      value() === valueOf(p.password)
        ? null
        : {
            kind: 'passwordMismatch',
            message: $localize`:@@register.passwordMismatch:The passwords do not match.`,
          },
    );
  });

  constructor() {
    void this.session.loadOptions().then((o) => this.closed.set(o?.registrationEnabled === false));
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async register(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const { username, displayName, password } = this.model();
      const r = await this.session.register({ username, displayName, password });
      if (r.ok) {
        await this.router.navigateByUrl(safeReturn(this.returnTo, '/welcome'));
        return undefined;
      }
      if (r.failure.kind === 'api' && r.failure.body.error === 'RegistrationClosed')
        this.closed.set(true);
      return serverErrors(r.failure, {
        codes: { UsernameTaken: this.form.username },
        fields: {
          username: this.form.username,
          displayName: this.form.displayName,
          password: this.form.password,
        },
      });
    });
  }
}
