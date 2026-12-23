import { Clipboard } from '@angular/cdk/clipboard';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormField, form, hidden, maxLength, required, submit } from '@angular/forms/signals';

import type {
  AccessTarget,
  AccessTargetView,
  CreateAccessToken,
  WalletId,
} from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { dateOf } from '../../core/entries/entry-time';
import { serverErrors } from '../../core/errors/server-errors';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { type SegmentOption, Segmented } from '../../ui/segmented/segmented';
import { type TabOption, Tabs } from '../../ui/tabs/tabs';
import { Toasts } from '../../ui/toast/toast';
import { claudeCodeCommand, mcpConfig, mcpServer } from './access-snippets';
import type { AccessTokensStore } from './access-tokens-store';

export interface CreateTokenData {
  readonly store: AccessTokensStore;
}

type Scope = CreateAccessToken['scope'];
type Client = 'claude-code' | 'other';
type Target = AccessTarget['kind'];

/** The request's fields, flat: the chosen wallet stays while «Адміністрування» is chosen. */
interface TokenForm {
  name: string;
  target: Target;
  walletId: WalletId;
  scope: Scope;
  expiresInDays: number | null;
}

/** What was just created: the secret (shown once, dropped when the dialog is destroyed) and what it opens. */
interface Created {
  readonly name: string;
  readonly target: AccessTargetView;
  secret: string;
}

const DayMillis = 86_400_000;

/**
 * The create dialog for an access token. After creation the same dialog shows the secret once, with the endpoint URL
 * and the connection snippets; the secret lives in this component only and is dropped when it is destroyed.
 */
@Component({
  selector: 'ws-create-token-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, Input, Segmented, Select, Tabs],
  templateUrl: './create-token-dialog.html',
})
export class CreateTokenDialog {
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly data = inject<CreateTokenData>(DIALOG_DATA);
  private readonly wallets = inject(Wallets);
  private readonly clipboard = inject(Clipboard);
  private readonly toasts = inject(Toasts);
  /** Read once: the choice must not leave the open dialog, whatever happens to the role meanwhile. */
  protected readonly admin = inject(SessionStore).isAdmin();

  protected readonly walletList = computed(() => this.wallets.list() ?? []);
  protected readonly model = signal<TokenForm>({
    name: '',
    target: 'Wallet',
    walletId: (this.wallets.current()?.id ?? this.wallets.list()?.[0]?.id ?? '') as WalletId,
    scope: 'Read',
    expiresInDays: 90,
  });
  protected readonly form = form(this.model, (t) => {
    required(t.name, {
      message: $localize`:@@accessToken.nameRequired:Enter a name for the token.`,
    });
    // Hidden, not only optional: a server error left on the field would keep an admin token from being submitted.
    hidden(t.walletId, { when: ({ valueOf }) => valueOf(t.target) === 'Admin' });
    required(t.walletId, {
      message: $localize`:@@accessToken.walletRequired:Choose a wallet.`,
    });
    maxLength(t.name, 64, {
      message: $localize`:@@accessToken.nameMax:The name can have at most 64 characters.`,
    });
  });

  protected readonly limitReached = signal(false);
  protected readonly created = signal<Created | null>(null);
  protected readonly client = signal<Client>('claude-code');

  protected readonly server = computed(() =>
    mcpServer(location.origin, this.created()?.target.kind ?? 'Wallet'),
  );
  protected readonly command = computed(() =>
    claudeCodeCommand(this.server(), this.created()?.secret ?? ''),
  );
  protected readonly config = computed(() =>
    mcpConfig(this.server(), this.created()?.secret ?? ''),
  );
  /** «Гаманець» is chosen and there is no wallet to choose. */
  protected readonly noWallet = computed(
    () => this.model().target === 'Wallet' && this.walletList().length === 0,
  );

  protected readonly targetLabel = $localize`:@@accessToken.target:Opens`;
  protected readonly targets: readonly SegmentOption<Target>[] = [
    { value: 'Wallet', label: $localize`:@@accessToken.wallet:Wallet` },
    { value: 'Admin', label: $localize`:@@accessToken.targetAdmin:Administration` },
  ];
  protected readonly accessLabel = $localize`:@@accessToken.access:Access`;
  protected readonly expiryLabel = $localize`:@@accessToken.expiry:Validity`;
  protected readonly clientLabel = $localize`:@@accessToken.client:Client`;
  protected readonly scopes: readonly SegmentOption<Scope>[] = [
    { value: 'Read', label: $localize`:@@accessToken.scopeRead:Read only` },
    { value: 'ReadWrite', label: $localize`:@@accessToken.scopeReadWrite:Read and change` },
  ];
  protected readonly expiries: readonly SegmentOption<string>[] = [
    { value: '30', label: $localize`:@@accessToken.days30:30 days` },
    { value: '90', label: $localize`:@@accessToken.days90:90 days` },
    { value: '365', label: $localize`:@@accessToken.year:A year` },
    { value: 'none', label: $localize`:@@accessToken.noExpiry:No expiry` },
  ];
  protected readonly clients: readonly TabOption<Client>[] = [
    { value: 'claude-code', label: $localize`:@@accessToken.clientClaudeCode:Claude Code` },
    { value: 'other', label: $localize`:@@accessToken.clientOther:Other clients` },
  ];

  protected readonly scopeHint = computed(() => {
    const { target, scope } = this.model();
    if (target === 'Admin')
      return scope === 'Read'
        ? $localize`:@@accessToken.scopeReadAdminHint:The assistant sees the global data, but changes nothing.`
        : $localize`:@@accessToken.scopeReadWriteAdminHint:The assistant can also create, edit and delete global data. Every wallet will see the changes.`;
    return scope === 'Read'
      ? $localize`:@@accessToken.scopeReadHint:The assistant sees accounts, entries, balances and analytics, but changes nothing.`
      : $localize`:@@accessToken.scopeReadWriteHint:The assistant can also record, edit and delete entries and change accounts, as you can.`;
  });
  protected readonly expiryChoice = computed(() => String(this.model().expiresInDays ?? 'none'));
  protected readonly expiryHint = computed(() => {
    const days = this.model().expiresInDays;
    if (days == null)
      return $localize`:@@accessToken.noExpiryHint:The token works until you revoke it.`;
    const until = dateOf(
      new Date(Date.now() + days * DayMillis).toISOString(),
      this.wallets.zone(),
    );
    return $localize`:@@accessToken.expiryHint:Valid until ${until}:until:.`;
  });
  protected readonly warning = computed(() => {
    const target = this.created()?.target;
    if (target?.kind === 'Admin')
      return $localize`:@@accessToken.secretWarningAdmin:Copy the token now: it is not shown after the window closes. Whoever has the token acts in administration on your behalf.`;
    const walletName = target?.walletName ?? '';
    return $localize`:@@accessToken.secretWarning:Copy the token now: it is not shown after the window closes. Whoever has the token acts in “${walletName}:wallet:” on your behalf.`;
  });
  protected readonly createdHeading = computed(() => {
    const name = this.created()?.name ?? '';
    return $localize`:@@accessToken.createdHeading:Token “${name}:name:” created`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      const created = this.created();
      if (created) created.secret = '';
      this.created.set(null);
    });
    if (!this.wallets.list()) void this.wallets.load().then(() => this.preselect());
  }

  private preselect(): void {
    if (this.model().walletId) return;
    const id = this.wallets.current()?.id ?? this.wallets.list()?.[0]?.id;
    if (id) this.model.update((m) => ({ ...m, walletId: id }));
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected setTarget(target: Target): void {
    this.model.update((m) => ({ ...m, target }));
  }

  protected setScope(scope: Scope): void {
    this.model.update((m) => ({ ...m, scope }));
  }

  protected setExpiry(choice: string): void {
    this.model.update((m) => ({ ...m, expiresInDays: choice === 'none' ? null : Number(choice) }));
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const { name, target, walletId, scope, expiresInDays } = this.model();
      const body: CreateAccessToken = {
        name: name.trim(),
        target: target === 'Admin' ? { kind: 'Admin' } : { kind: 'Wallet', walletId },
        scope,
        expiresInDays,
      };
      const r = await this.data.store.create(body);
      if (r.ok) {
        const { token, secret } = r.value;
        this.created.set({ name: token.name, target: token.target, secret });
        return undefined;
      }
      if (r.failure.kind === 'api' && r.failure.body.error === 'AccessTokenLimitReached') {
        this.limitReached.set(true);
        return undefined;
      }
      return serverErrors(r.failure, {
        codes: { AccessTokenWalletNotFound: this.form.walletId },
        fields: { name: this.form.name },
      });
    });
  }

  protected copy(text: string, title: string): void {
    if (this.clipboard.copy(text)) this.toasts.show('ok', title);
    else
      this.toasts.show(
        'err',
        $localize`:@@accessToken.copyFailed:Could not copy`,
        $localize`:@@accessToken.copyFailedText:Select the text in the window and copy it by hand`,
      );
  }

  protected copyToken(): void {
    this.copy(this.created()?.secret ?? '', $localize`:@@accessToken.tokenCopied:Token copied`);
  }

  protected copyUrl(): void {
    this.copy(this.server().url, $localize`:@@accessToken.urlCopied:Address copied`);
  }

  protected copyCommand(): void {
    this.copy(this.command(), $localize`:@@accessToken.commandCopied:Command copied`);
  }

  protected copyConfig(): void {
    this.copy(this.config(), $localize`:@@accessToken.configCopied:Configuration copied`);
  }
}
