import { Clipboard } from '@angular/cdk/clipboard';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormField, form, maxLength, required, submit } from '@angular/forms/signals';

import type { CreateAccessToken, WalletId } from '../../api/generated';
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
import { claudeCodeCommand, mcpConfig, mcpUrl } from './access-snippets';
import type { AccessTokensStore } from './access-tokens-store';

export interface CreateTokenData {
  readonly store: AccessTokensStore;
}

type Scope = CreateAccessToken['scope'];
type Client = 'claude-code' | 'other';

/** What was just created: the secret (shown once, dropped when the dialog is destroyed) and the wallet's name. */
interface Created {
  readonly name: string;
  readonly walletName: string;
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

  protected readonly walletList = computed(() => this.wallets.list() ?? []);
  protected readonly model = signal<CreateAccessToken>({
    name: '',
    walletId: (this.wallets.current()?.id ?? this.wallets.list()?.[0]?.id ?? '') as WalletId,
    scope: 'Read',
    expiresInDays: 90,
  });
  protected readonly form = form(this.model, (t) => {
    required(t.name, {
      message: $localize`:@@accessToken.nameRequired:Enter a name for the token.`,
    });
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

  protected readonly url = mcpUrl(location.origin);
  protected readonly command = computed(() =>
    claudeCodeCommand(this.url, this.created()?.secret ?? ''),
  );
  protected readonly config = computed(() => mcpConfig(this.url, this.created()?.secret ?? ''));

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

  protected readonly scopeHint = computed(() =>
    this.model().scope === 'Read'
      ? $localize`:@@accessToken.scopeReadHint:The assistant sees accounts, entries, balances and analytics, but changes nothing.`
      : $localize`:@@accessToken.scopeReadWriteHint:The assistant can also record, edit and delete entries and change accounts, as you can.`,
  );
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
    const walletName = this.created()?.walletName ?? '';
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

  protected setScope(scope: Scope): void {
    this.model.update((m) => ({ ...m, scope }));
  }

  protected setExpiry(choice: string): void {
    this.model.update((m) => ({ ...m, expiresInDays: choice === 'none' ? null : Number(choice) }));
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const body = { ...this.model(), name: this.model().name.trim() };
      const r = await this.data.store.create(body);
      if (r.ok) {
        const walletName = r.value.token.walletName;
        this.created.set({ name: r.value.token.name, walletName, secret: r.value.secret });
        return undefined;
      }
      if (r.failure.kind === 'api' && r.failure.body.error === 'AccessTokenLimitReached') {
        this.limitReached.set(true);
        return undefined;
      }
      return serverErrors(r.failure, {
        codes: { AccessTokenWalletNotFound: this.form.walletId },
        fields: {
          name: this.form.name,
          walletId: this.form.walletId,
        },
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
    this.copy(this.url, $localize`:@@accessToken.urlCopied:Address copied`);
  }

  protected copyCommand(): void {
    this.copy(this.command(), $localize`:@@accessToken.commandCopied:Command copied`);
  }

  protected copyConfig(): void {
    this.copy(this.config(), $localize`:@@accessToken.configCopied:Configuration copied`);
  }
}
