import { Component, computed, input } from '@angular/core';

import type { AccountView } from '../../../api/generated';
import { Chip } from '../../../ui/chip/chip';
import { Icon } from '../../../ui/icon/icon';
import { systemText } from './account-labels';

/** The read-only card with the wallet's system accounts, named by role. */
@Component({
  selector: 'ws-system-accounts',
  imports: [Chip, Icon],
  template: `
    <div class="card-head">
      <div class="card-head-main">
        <h3 i18n="@@accounts.system">System accounts</h3>
        <span class="field-hint" i18n="@@accounts.systemHint">
          Created with the wallet. They cannot be changed or archived.
        </span>
      </div>
    </div>
    <div class="list">
      @for (row of rows(); track row.id) {
        <div class="row">
          <ws-chip size="sm"><ws-icon [name]="row.icon" [size]="15" /></ws-chip>
          <div class="row-main">
            <div class="row-title">{{ row.name }}</div>
            <div class="row-sub">{{ row.about }}</div>
          </div>
        </div>
      }
    </div>
  `,
  host: { class: 'card' },
})
export class SystemAccounts {
  readonly accounts = input.required<readonly AccountView[]>();

  protected readonly rows = computed(() =>
    this.accounts().flatMap((a) => (a.role ? [{ id: a.id, ...systemText(a.role) }] : [])),
  );
}
