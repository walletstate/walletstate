import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import type { Delimiter, MapperView, SourceView } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { type TabOption, Tabs } from '../../ui/tabs/tabs';
import { ImportsStore } from './imports-store';
import { whenText } from './source-text';

type TabId = 'sources' | 'mappers' | 'lookups';

const tabUrls: Record<TabId, string> = {
  sources: '/imports',
  mappers: '/imports/mappers',
  lookups: '/imports/lookups',
};

const delimiterText: Record<Delimiter, string> = {
  Comma: ',',
  Semicolon: ';',
  Tab: '⇥',
};

/** «Імпорт»: the wallet's sources, mappers and lookups, each on a tab of its own (the tabs are routes). */
@Component({
  selector: 'ws-imports-page',
  imports: [Button, Empty, ErrorState, Icon, Pill, RouterLink, SkeletonRows, Tabs],
  templateUrl: './imports-page.html',
  styles: `
    .im-meta {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
      flex-wrap: wrap;
    }
    .im-row .row-sub > span + span {
      margin-inline-start: 0.3em;
    }
    .im-row {
      color: inherit;
      text-decoration: none;
    }
  `,
})
export class ImportsPage {
  /** The tab, from the route's data. */
  readonly tab = input<TabId>('sources');

  protected readonly store = inject(ImportsStore);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly wallets = inject(Wallets);

  protected readonly tabs = computed<readonly TabOption<TabId>[]>(() => [
    {
      value: 'sources',
      label: $localize`:@@imports.tabSources:Sources`,
      badge: this.store.sources().length,
    },
    {
      value: 'mappers',
      label: $localize`:@@imports.tabMappers:Mappers`,
      badge: this.store.mappers().length,
    },
    {
      value: 'lookups',
      label: $localize`:@@imports.tabLookups:Lookups`,
      badge: this.store.lookups().length,
    },
  ]);

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => this.store.enter(wallet));
    });
  }

  protected go(tab: TabId): void {
    void this.router.navigateByUrl(tabUrls[tab]);
  }

  protected reload(): void {
    void this.store.load();
  }

  protected delimiter(m: MapperView): string {
    return m.extract.delimiter ? delimiterText[m.extract.delimiter] : ',';
  }

  protected mapperName(s: SourceView): string {
    return this.store.mappers().find((m) => m.id === s.mapper)?.name ?? '';
  }

  protected lastDelivery(s: SourceView): string | null {
    return s.lastDeliveryAt ? whenText(s.lastDeliveryAt, this.wallets.zone()) : null;
  }

  protected hasFee(m: MapperView): boolean {
    return m.bindings.fees.length > 0;
  }
}
