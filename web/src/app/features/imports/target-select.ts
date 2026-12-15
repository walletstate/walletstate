import { Component, computed, inject, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import type { AccountType } from '../../api/generated';
import { EntryLookups, accountName } from '../../core/entries/entry-lookups';
import { groupWalletAssets } from '../../core/wallet-assets/wallet-asset-groups';
import { walletAssetName } from '../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { FoldersStore } from '../../core/folders/folders-store';

interface Choice {
  readonly id: string;
  readonly label: string;
}

interface Group {
  readonly key: string;
  readonly label: string | null;
  readonly items: readonly Choice[];
}

/**
 * One account or one asset of the wallet in a select, grouped by folder: accounts that are active and not system ones
 * (of the types given, or any), or the wallet's enabled assets. An empty value shows `none`; a value that is no longer
 * offered (a retired account) stays visible so the server can name it.
 */
@Component({
  selector: 'ws-target-select',
  template: `
    <select
      class="select"
      [class.is-error]="wsInvalid()"
      [attr.id]="inputId()"
      [attr.aria-label]="label()"
      [disabled]="disabled()"
      (change)="pick($any($event.target).value)"
      (blur)="touched.set(true)"
    >
      @if (none(); as text) {
        <option value="" [selected]="value() === ''">{{ text }}</option>
      }
      @if (stale(); as s) {
        <option [value]="s.id" selected>{{ s.label }}</option>
      }
      @for (group of groups(); track group.key) {
        <optgroup [label]="group.label ?? topLevel">
          @for (choice of group.items; track choice.id) {
            <option [value]="choice.id" [selected]="choice.id === value()">
              {{ choice.label }}
            </option>
          }
        </optgroup>
      }
    </select>
  `,
})
export class TargetSelect implements FormValueControl<string> {
  readonly value = model('');
  readonly touched = model(false);
  readonly disabled = input(false);
  readonly kind = input.required<'account' | 'asset'>();
  /** The account types offered; any when empty. */
  readonly types = input<readonly AccountType[]>([]);
  readonly label = input.required<string>();
  readonly inputId = input<string>();
  /** The text of the empty choice; no empty choice when missing. */
  readonly none = input<string>();
  readonly wsInvalid = input(false);

  private readonly accounts = inject(EntryLookups);
  private readonly assets = inject(WalletAssetsStore);
  private readonly folders = inject(FoldersStore);
  protected readonly topLevel = $localize`:@@account.topLevel:Top level`;

  private readonly all = computed<readonly Group[]>(() => {
    if (this.kind() === 'asset') {
      const list = this.assets.active().filter((w) => w.asset.isActive);
      return groupWalletAssets(this.folders.tree(), list).map((g) => ({
        key: g.key,
        label: g.label,
        items: g.items.map((w) => ({
          id: w.asset.id as string,
          label: `${w.asset.ticker} · ${walletAssetName(w)}`,
        })),
      }));
    }
    const types = this.types();
    const list = this.accounts
      .ordered(this.accounts.accounts())
      .filter((a) => !a.role && a.isActive && (types.length === 0 || types.includes(a.type)));
    const groups: { key: string; label: string | null; items: Choice[] }[] = [];
    for (const a of list) {
      const path = this.accounts.folderPath(a);
      const key = `${path}`;
      let group = groups.find((g) => g.key === key);
      if (!group) {
        group = { key, label: path || null, items: [] };
        groups.push(group);
      }
      group.items.push({ id: a.id, label: accountName(a) });
    }
    return groups;
  });

  protected readonly groups = this.all;

  protected readonly stale = computed<Choice | null>(() => {
    const id = this.value();
    if (id === '' || this.all().some((g) => g.items.some((c) => c.id === id))) return null;
    return {
      id,
      label:
        this.kind() === 'asset'
          ? (this.assets.of(id as never)?.asset.ticker ?? id)
          : this.accounts.nameOf(id as never),
    };
  });

  protected pick(id: string): void {
    this.value.set(id);
  }
}
