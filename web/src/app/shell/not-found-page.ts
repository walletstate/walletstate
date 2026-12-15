import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../ui/button/button';
import { Empty } from '../ui/states/states';

@Component({
  selector: 'ws-not-found-page',
  imports: [Button, Empty, RouterLink],
  template: `
    <div class="page page-form">
      <ws-empty icon="search" [heading]="heading" [text]="text">
        <a wsButton="primary" routerLink="/home" i18n="@@notFound.home">Go to Home</a>
      </ws-empty>
    </div>
  `,
})
export class NotFoundPage {
  protected readonly heading = $localize`:@@notFound.heading:Page not found`;
  protected readonly text = $localize`:@@notFound.text:The link may be outdated, or the page has moved.`;
}
