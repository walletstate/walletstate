import { booleanAttribute, Component, computed, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import { filterZones, utcOffset } from '../../core/wallet/zone-offset';
import { SearchSelect } from '../search-select/search-select';

/** A time zone chosen from a long list; the button and the options show `zone · UTC±hh:mm`. */
@Component({
  selector: 'ws-zone-picker',
  imports: [SearchSelect],
  template: `
    <ws-search-select
      [options]="zones()"
      [chosen]="value()"
      [matching]="matching"
      [row]="row"
      [disabled]="disabled()"
      [inputId]="inputId()"
      [wsInvalid]="wsInvalid()"
      [describedBy]="describedBy()"
      i18n-searchLabel="@@zone.search"
      searchLabel="Search zones"
      i18n-listLabel="@@zone.listLabel"
      listLabel="Time zone"
      i18n-emptyText="@@zone.none"
      emptyText="No zone matches."
      (picked)="value.set($event)"
    >
      <span>{{ value() }}</span>
      <span class="zone-off">{{ offsetOf(value()) }}</span>
    </ws-search-select>
    <ng-template #row let-zone>
      {{ zone }}<span class="zone-off">{{ offsetOf(zone) }}</span>
    </ng-template>
  `,
})
export class ZonePicker implements FormValueControl<string> {
  readonly value = model('');
  readonly zones = input.required<readonly string[]>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** The id of the button; the field's label (`<id>-label`) and the chosen zone name it. */
  readonly inputId = input<string>();
  /** The look and the `aria-invalid` of a field with errors; `describedBy` is the id of the error text. */
  readonly wsInvalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();

  private readonly now = new Date();

  /** The offsets are read once per list: the browser's zone data is asked for each zone only here. */
  private readonly offsets = computed(
    () => new Map(this.zones().map((z) => [z, utcOffset(z, this.now)] as const)),
  );
  protected readonly matching = (text: string): readonly string[] =>
    filterZones(this.zones(), this.offsets(), text);

  protected offsetOf(zone: string): string {
    return this.offsets().get(zone) ?? utcOffset(zone, this.now);
  }
}
