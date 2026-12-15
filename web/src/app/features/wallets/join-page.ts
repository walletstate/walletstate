import { toSignal } from '@angular/core/rxjs-interop';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormField, form, readonly, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';

import type { WalletId } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { SignInRedirect } from '../../core/auth/sign-in-redirect';
import { errorText } from '../../core/errors/error-text';
import { ruleText } from '../../core/errors/rule-text';
import { serverErrors } from '../../core/errors/server-errors';
import { Wallets } from '../../core/wallet/wallets';
import { Brand } from '../../ui/brand/brand';
import { Button } from '../../ui/button/button';
import { Icon } from '../../ui/icon/icon';
import { Input } from '../../ui/field/field';
import { Toasts } from '../../ui/toast/toast';

/** Joining a wallet by an invitation code: the link fills the code in, the user confirms. */
@Component({
  selector: 'ws-join-page',
  imports: [Brand, Button, FormField, Icon, Input],
  templateUrl: './join-page.html',
  host: { class: 'auth-page' },
})
export class JoinPage {
  private readonly session = inject(SessionStore);
  private readonly wallets = inject(Wallets);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly signIn = inject(SignInRedirect);
  private readonly toasts = inject(Toasts);

  protected readonly displayName = computed(() => this.session.user()?.displayName ?? '');
  protected readonly model = signal({ code: '' });
  protected readonly form = form(this.model, (p) => {
    required(p.code, {
      message: $localize`:@@join.codeRequired:Enter the invitation code.`,
    });
    readonly(p.code, () => this.busy());
  });
  private readonly joining = signal(false);
  /** The wallet the code belongs to, when the user is in it already. */
  protected readonly member = signal<WalletId | null>(null);
  protected readonly entering = signal(false);
  /** The code cannot be edited while a request runs. */
  protected readonly busy = computed(() => this.joining() || this.entering());
  protected readonly failure = signal<string | null>(null);

  private readonly fragment = toSignal(this.route.fragment, { initialValue: null });

  protected readonly codeError = computed(() => {
    const field = this.form.code();
    return field.touched() ? (field.errors()[0]?.message ?? null) : null;
  });

  constructor() {
    // The link's code, also when the fragment changes while the page is open; it never joins by itself.
    effect(() => {
      const code = this.fragment();
      if (code) untracked(() => this.model.set({ code }));
    });
    // A changed code is a new question: the wallet found for the old one no longer applies.
    effect(() => {
      void this.model().code;
      untracked(() => {
        this.member.set(null);
        this.failure.set(null);
      });
    });
  }

  protected async join(event: Event): Promise<void> {
    event.preventDefault();
    if (this.member()) return;
    this.failure.set(null);
    await submit(this.form, async () => {
      this.joining.set(true);
      const r = await this.wallets.join(this.model().code);
      this.joining.set(false);
      if (r.ok) {
        const name = r.value.name;
        this.toasts.show('ok', $localize`:@@join.joined:You joined the wallet “${name}:name:”`);
        await this.router.navigateByUrl('/home');
        return undefined;
      }
      if (r.failure.kind === 'api' && r.failure.body.error === 'AlreadyWalletMember') {
        this.member.set(r.failure.body.details.wallet);
        return undefined;
      }
      if (r.failure.kind === 'api' && r.failure.body.error === 'ValidationFailed')
        // Whatever rule the code breaks (length, symbols), the person needs to know what a code looks like.
        return [
          {
            kind: 'server',
            message: ruleText({ kind: 'pattern', format: 'inviteCode' }),
            fieldTree: this.form.code,
          },
        ];
      const errors = serverErrors(r.failure, {
        fields: { code: this.form.code },
        codes: { InviteNotFound: this.form.code, InviteExpired: this.form.code },
      });
      // An error on the form itself would block another try with the same code.
      this.failure.set(errors.find((e) => !e.fieldTree)?.message ?? null);
      return errors.filter((e) => e.fieldTree);
    });
  }

  /** One button for both steps, so focus stays on it: joins, or opens the wallet the user is in already. */
  protected primary(event: Event): void {
    if (!this.member()) return;
    event.preventDefault();
    void this.openWallet();
  }

  private async openWallet(): Promise<void> {
    const id = this.member();
    if (!id || this.entering()) return;
    this.entering.set(true);
    await this.wallets.load();
    const r = await this.wallets.enter(id);
    this.entering.set(false);
    if (!r.ok) {
      this.failure.set(errorText(r.failure).message);
      return;
    }
    await this.router.navigateByUrl('/home');
  }

  protected cancel(): Promise<boolean> {
    return this.router.navigateByUrl('/home');
  }

  protected signOut(): Promise<void> {
    return this.signIn.signOut(this.router.url);
  }
}
