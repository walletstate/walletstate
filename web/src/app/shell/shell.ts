import { Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

import { NewEntry } from '../core/entries/new-entry';
import { Brand } from '../ui/brand/brand';
import { Button } from '../ui/button/button';
import { Icon } from '../ui/icon/icon';
import { ActiveDestination } from './active-destination';
import { destinations } from './destinations';
import { PageTitle } from '../core/page/page-title';
import { UserMenu } from './user-menu';
import { WalletSwitcher } from './wallet-switcher';

/** The app shell: sidebar (wide), icon rail (tablet) or bottom bar with a floating action (phone). */
@Component({
  selector: 'ws-shell',
  imports: [Brand, Button, Icon, RouterLink, RouterOutlet, UserMenu, WalletSwitcher],
  templateUrl: './shell.html',
  host: { class: 'app' },
})
export class Shell {
  private readonly pageTitle = inject(PageTitle);
  private readonly newEntry = inject(NewEntry);
  protected readonly title = this.pageTitle.current;
  protected readonly back = this.pageTitle.back;
  protected readonly active = inject(ActiveDestination).path;

  protected addEntry(): void {
    this.newEntry.open();
  }

  protected backLabel(label: string): string {
    return $localize`:@@nav.back:Back to ${label}:label:`;
  }
  protected readonly destinations = destinations;
  protected readonly phoneDestinations = destinations.filter((d) => d.onPhone);
}
