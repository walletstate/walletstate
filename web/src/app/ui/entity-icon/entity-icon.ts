import { booleanAttribute, Component, computed, inject, input, signal } from '@angular/core';

import { AdminApi, IconsApi } from '../../api/generated';

/**
 * The picture of an icon, shown only through an `<img>`; without an icon, or when the picture cannot be loaded,
 * the projected content (the type glyph, the ticker chip) is shown instead.
 */
@Component({
  selector: 'ws-entity-icon',
  template: `
    @if (src(); as url) {
      <img
        class="ent-icon"
        [class.ent-icon-lg]="size() === 'lg'"
        [class.is-round]="round()"
        [src]="url"
        alt=""
        loading="lazy"
        (error)="broken.set(iconId() ?? null)"
      />
    } @else {
      <ng-content />
    }
  `,
  host: { style: 'display: contents' },
})
export class EntityIcon {
  private readonly icons = inject(IconsApi);
  private readonly admin = inject(AdminApi);

  readonly iconId = input<string | null | undefined>();
  /** `md` is 20 px (trees), `lg` 30 px (lists and headers). */
  readonly size = input<'md' | 'lg'>('md');
  readonly round = input(false, { transform: booleanAttribute });
  /** The admin route serves global icons without a wallet. */
  readonly global = input(false, { transform: booleanAttribute });

  protected readonly broken = signal<string | null>(null);

  protected readonly src = computed(() => {
    const id = this.iconId();
    if (!id || this.broken() === id) return null;
    return this.global() ? this.admin.globalIconContentUrl(id) : this.icons.iconContentUrl(id);
  });
}
