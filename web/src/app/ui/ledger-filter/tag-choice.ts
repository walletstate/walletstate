import { Component, input, output, signal } from '@angular/core';
import { inject } from '@angular/core';

import { MaxTags } from '../../core/ledger-filter/ledger-filter';
import { type TagFilterValue, type TagKind, tagFilterText } from '../../core/tags/tag-filter';
import { TagsStore } from '../../core/tags/tags-store';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';
import { TagPicker } from '../tag-filter/tag-picker';

/**
 * «Теги»: the tags chosen as removable chips, and «Додати тег», which opens the key and value picker of the tag filter
 * (fed by `GET /api/tags` for `kinds`). Picking a tag adds it; tags combine as the ledger filter says (OR within a key's values).
 */
@Component({
  selector: 'ws-tag-choice',
  imports: [Button, Icon, TagPicker],
  providers: [TagsStore],
  template: `
    @if (tags().length) {
      <div class="filter-chosen">
        @for (tag of tags(); track text(tag)) {
          <span class="filter-chip">
            <span class="tag-value">{{ text(tag) }}</span>
            <button type="button" [attr.aria-label]="removeLabel(tag)" (click)="remove(tag)">
              <ws-icon name="x" [size]="14" [stroke]="2" />
            </button>
          </span>
        }
      </div>
    }
    <button
      type="button"
      wsButton="soft"
      size="sm"
      [attr.aria-expanded]="adding()"
      [disabled]="full()"
      (click)="toggle()"
    >
      <ws-icon name="plus" [size]="15" /><span i18n="@@ledgerFilter.tags.add">Add a tag</span>
    </button>
    @if (full()) {
      <p class="form-note" role="status" i18n="@@ledgerFilter.tags.limit">
        Up to {{ maxTags }} tags
      </p>
    }
    @if (adding() && !full()) {
      <div
        class="menu tag-filter-pop tag-filter-pop-inline"
        role="group"
        i18n-aria-label="@@ledgerFilter.tags.picker"
        aria-label="Tag to add"
      >
        <ws-tag-picker [tags]="store.list()" [status]="store.status()" (pick)="add($event)" />
      </div>
    }
  `,
  host: { style: 'display: contents' },
})
export class TagChoice {
  readonly tags = input<readonly TagFilterValue[]>([]);
  /** What the screen's rows are tagged with: the picker lists the keys of these kinds. */
  readonly kinds = input<readonly TagKind[]>(['Entry', 'Posting']);
  /** The filter holds as many tags as it may: no more can be added. */
  readonly full = input(false);
  readonly changed = output<readonly TagFilterValue[]>();

  protected readonly maxTags = MaxTags;
  protected readonly store = inject(TagsStore);
  protected readonly adding = signal(false);

  protected text(tag: TagFilterValue): string {
    return tagFilterText(tag);
  }

  protected removeLabel(tag: TagFilterValue): string {
    const text = tagFilterText(tag);
    return $localize`:@@ledgerFilter.tags.remove:Remove the tag ${text}:tag:`;
  }

  protected toggle(): void {
    const open = !this.adding();
    this.adding.set(open);
    if (open) void this.store.load(this.kinds(), true);
  }

  protected add(tag: TagFilterValue | null): void {
    if (!tag || this.full()) return;
    const text = tagFilterText(tag);
    if (!this.tags().some((t) => tagFilterText(t) === text))
      this.changed.emit([...this.tags(), tag]);
    this.adding.set(false);
  }

  protected remove(tag: TagFilterValue): void {
    const text = tagFilterText(tag);
    this.changed.emit(this.tags().filter((t) => tagFilterText(t) !== text));
  }
}
