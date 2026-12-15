import { Component } from '@angular/core';

import { Empty } from '../ui/states/states';

/** Stands in for a destination until its feature lands. */
@Component({
  selector: 'ws-placeholder-page',
  imports: [Empty],
  template: `
    <div class="page page-form">
      <ws-empty icon="inbox" [heading]="heading" [text]="text" />
    </div>
  `,
})
export class PlaceholderPage {
  protected readonly heading = $localize`:@@placeholder.heading:This section is coming soon`;
  protected readonly text = $localize`:@@placeholder.text:This section arrives together with its feature.`;
}
