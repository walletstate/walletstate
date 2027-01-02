import { booleanAttribute, Component, computed, input, model } from '@angular/core';

import type { AssetId } from '../../api/generated';
import { Chip } from '../../ui/chip/chip';
import { SearchSelect } from '../../ui/search-select/search-select';
import type { PriceChoice } from './price-dialog';

/** An asset chosen from a list that can be long; the button and the options show the asset's chip and name. */
@Component({
  selector: 'ws-asset-select',
  imports: [Chip, SearchSelect],
  template: `
    <ws-search-select
      popup="dialog"
      [options]="options()"
      [chosen]="chosen()"
      [matching]="matching"
      [row]="row"
      [disabled]="disabled()"
      [inputId]="inputId()"
      i18n-searchLabel="@@ledgerFilter.search.asset"
      searchLabel="Search for an asset"
      i18n-listLabel="@@price.asset"
      listLabel="Asset"
      i18n-emptyText="@@picker.none.global"
      emptyText="No matching assets"
      (picked)="value.set($event.id)"
    >
      @if (chosen(); as c) {
        <ws-chip asset size="sm">{{ monogram(c) }}</ws-chip>
        <span>{{ c.ticker }} · {{ c.name }}</span>
      }
    </ws-search-select>
    <ng-template #row let-o>
      <ws-chip asset size="sm">{{ monogram(o) }}</ws-chip>
      <span>{{ o.ticker }} · {{ o.name }}</span>
    </ng-template>
  `,
})
export class AssetSelect {
  readonly value = model<AssetId | ''>('');
  readonly options = input.required<readonly PriceChoice[]>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** The id of the button; the field's label (`<id>-label`) and the chosen asset name it. */
  readonly inputId = input<string>();

  protected readonly chosen = computed(() => this.options().find((o) => o.id === this.value()));
  protected readonly matching = (query: string): readonly PriceChoice[] => {
    const text = query.trim().toLowerCase();
    return this.options().filter(
      (o) => text === '' || `${o.ticker} ${o.name}`.toLowerCase().includes(text),
    );
  };

  protected monogram(choice: PriceChoice): string {
    return choice.ticker.slice(0, 3).toLocaleUpperCase('uk-UA');
  }
}
