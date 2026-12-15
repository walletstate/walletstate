import {
  Component,
  type OnInit,
  booleanAttribute,
  computed,
  input,
  output,
  signal,
} from '@angular/core';

import type { TagSummary } from '../../api/generated';
import type { TagFilterValue } from '../../core/tags/tag-filter';
import { matchingKeys } from '../../core/tags/tag-suggest';
import type { TagsStatus } from '../../core/tags/tags-store';
import { Button } from '../button/button';

/**
 * The inside of the tag filter: a key field and the key's values, «Any» first. In a sheet (the phone) it has its own
 * heading with «Reset» and a «Done» button; `pick` reports every choice, `done` the button.
 */
@Component({
  selector: 'ws-tag-picker',
  imports: [Button],
  template: `
    @if (sheet()) {
      <div class="toolbar">
        <h2 class="modal-title toolbar-spacer" i18n="@@tagFilter.heading">Tag filter</h2>
        <button
          type="button"
          wsButton="ghost"
          size="sm"
          (click)="pick.emit(null)"
          i18n="@@tagFilter.clear"
        >
          Reset
        </button>
      </div>
    }
    @if (status() === 'ready' && tags().length === 0) {
      <div role="status" class="form-note" i18n="@@tagFilter.none">
        The wallet has no tags yet. Add them to accounts, subjects or entries.
      </div>
    } @else {
      <div class="field">
        <label for="tag-filter-key" i18n="@@tagFilter.key">Key</label>
        <input
          id="tag-filter-key"
          class="input"
          [class.input-lg]="sheet()"
          autocomplete="off"
          [value]="typed()"
          (input)="typed.set($any($event.target).value)"
          (keydown.enter)="enterKey($event)"
        />
      </div>
      @if (chosen(); as summary) {
        <div
          role="listbox"
          i18n-aria-label="@@tagFilter.valuesLabel"
          aria-label="Values of the key"
        >
          <div class="menu-label" i18n="@@tagFilter.values">Values</div>
          <button
            type="button"
            role="option"
            [class]="sheet() ? 'tag-option' : 'menu-item'"
            [attr.aria-selected]="anyOn()"
            (click)="pick.emit({ key: summary.key, value: null })"
            i18n="@@tagFilter.any"
          >
            Any
          </button>
          @for (v of summary.values; track v.value) {
            <button
              type="button"
              role="option"
              [class]="sheet() ? 'tag-option' : 'menu-item'"
              [class.is-hover]="valueOn(summary.key, v.value)"
              [attr.aria-selected]="valueOn(summary.key, v.value)"
              (click)="pick.emit({ key: summary.key, value: v.value })"
            >
              <span class="tag-value">{{ v.value }}</span>
            </button>
          }
        </div>
      } @else if (keys().length > 0) {
        <div role="listbox" i18n-aria-label="@@tagFilter.keysLabel" aria-label="Keys">
          @for (k of keys(); track k.key) {
            <button
              type="button"
              role="option"
              [class]="sheet() ? 'tag-option' : 'menu-item'"
              [attr.aria-selected]="false"
              (click)="typed.set(k.key)"
            >
              <b>{{ k.key }}</b>
            </button>
          }
        </div>
      }
    }
    @if (sheet()) {
      <button
        type="button"
        wsButton="primary"
        size="lg"
        (click)="done.emit()"
        i18n="@@tagFilter.done"
      >
        Done
      </button>
    }
  `,
  host: { style: 'display: contents' },
})
export class TagPicker implements OnInit {
  readonly tags = input.required<readonly TagSummary[]>();
  readonly status = input<TagsStatus>('idle');
  readonly value = input<TagFilterValue | null>(null);
  readonly sheet = input(false, { transform: booleanAttribute });
  readonly pick = output<TagFilterValue | null>();
  readonly done = output();

  protected readonly typed = signal('');
  protected readonly chosen = computed(() =>
    this.tags().find((s) => s.key === this.typed().trim()),
  );
  protected readonly keys = computed(() => matchingKeys(this.tags(), this.typed()));

  ngOnInit(): void {
    this.typed.set(this.value()?.key ?? '');
  }

  protected anyOn(): boolean {
    const v = this.value();
    return !!v && v.key === this.typed().trim() && v.value === null;
  }

  protected valueOn(key: string, value: string): boolean {
    const v = this.value();
    return v?.key === key && v.value === value;
  }

  protected enterKey(event: Event): void {
    event.preventDefault();
    const key = this.typed().trim();
    if (key) this.pick.emit({ key, value: null });
  }
}
