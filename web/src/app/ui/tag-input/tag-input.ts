import { booleanAttribute, Component, computed, input, model, signal } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import type { TagSummary } from '../../api/generated';
import { type Suggestion, suggest } from '../../core/tags/tag-suggest';
import { Tag } from '../tag/tag';

export interface KeyValueTag {
  readonly name: string;
  readonly value: string;
}

let nextId = 0;

/**
 * Tags as key=value: Enter adds, Backspace on an empty input removes the last one. With `suggestions` (the wallet's
 * tags for this kind) a list under the input offers keys, and after `=` the key's values; free text is still added.
 */
@Component({
  selector: 'ws-tag-input',
  imports: [Tag],
  template: `
    <div class="tag-input">
      @for (tag of value(); track $index) {
        <ws-tag [name]="tag.name" [value]="tag.value" removable (remove)="removeAt($index)" />
      }
      <input
        role="combobox"
        aria-autocomplete="list"
        autocomplete="off"
        [attr.id]="inputId()"
        [value]="draft()"
        [disabled]="disabled()"
        [attr.aria-label]="label()"
        [attr.placeholder]="placeholder() || null"
        [attr.aria-expanded]="shown()"
        [attr.aria-controls]="shown() ? listId : null"
        [attr.aria-activedescendant]="active() >= 0 ? optionId(active()) : null"
        (input)="typed($event)"
        (focus)="open.set(true)"
        (blur)="open.set(false)"
        (keydown.enter)="enter($event)"
        (keydown.arrowdown)="move($event, 1)"
        (keydown.arrowup)="move($event, -1)"
        (keydown.escape)="escape($event)"
        (keydown.backspace)="removeLast()"
      />
    </div>
    @if (shown()) {
      <div class="menu tag-suggest" role="listbox" [id]="listId" [attr.aria-label]="listLabel()">
        @if (found().mode === 'value') {
          <div class="menu-label" i18n="@@tags.valuesOf">Values of {{ found().key }}</div>
        } @else {
          <div class="menu-label" i18n="@@tags.keys">Keys</div>
        }
        @for (item of items(); track $index; let i = $index) {
          <button
            type="button"
            class="menu-item"
            role="option"
            [id]="optionId(i)"
            [class.is-hover]="i === active()"
            [attr.aria-selected]="i === active()"
            [attr.aria-disabled]="isPresent(item) || null"
            (mousedown)="$event.preventDefault()"
            (click)="choose(item)"
          >
            @if (item.kind === 'key') {
              <span
                ><b>{{ item.key }}</b
                >=…</span
              >
              <span class="tag-suggest-hint">
                @if (item.present) {
                  <ng-container i18n="@@tags.present">already added</ng-container>
                } @else {
                  {{ item.hint }}
                }
              </span>
            } @else {
              <span class="tag-value">{{ item.value }}</span>
              <span class="tag-suggest-hint" i18n="@@tags.uses">{item.count, plural,
                one {{{ item.count }} use}
                other {{{ item.count }} uses}
              }</span>
            }
          </button>
        }
      </div>
    }
  `,
})
export class TagInput implements FormValueControl<readonly KeyValueTag[]> {
  readonly value = model<readonly KeyValueTag[]>([]);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly label = input.required<string>();
  readonly inputId = input<string>();
  /** A hint shown while the input is empty, e.g. «Теги». */
  readonly placeholder = input('');
  /** The wallet's tags for what is being tagged; without them the input only takes typed tags. */
  readonly suggestions = input<readonly TagSummary[]>([]);

  protected readonly draft = signal('');
  protected readonly open = signal(false);
  protected readonly active = signal(-1);
  protected readonly listId = `ws-tag-list-${nextId++}`;

  protected readonly found = computed(() =>
    suggest(
      this.suggestions(),
      this.draft(),
      this.value().map((t) => t.name),
    ),
  );
  protected readonly items = computed(() => this.found().items);
  protected readonly shown = computed(
    () => this.open() && !this.disabled() && this.items().length > 0,
  );
  protected readonly listLabel = computed(() =>
    this.found().mode === 'value'
      ? $localize`:@@tags.valuesLabel:Values of the key ${this.found().key}:key:`
      : $localize`:@@tags.keysLabel:Tag keys`,
  );

  protected optionId(index: number): string {
    return `${this.listId}-${index}`;
  }

  protected isPresent(item: Suggestion): boolean {
    return item.kind === 'key' && item.present;
  }

  protected typed(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
    this.active.set(-1);
    this.open.set(true);
  }

  protected move(event: Event, step: number): void {
    const n = this.items().length;
    if (n === 0) return;
    event.preventDefault();
    this.open.set(true);
    this.active.update((i) => (i + step + n + (i < 0 && step < 0 ? 1 : 0)) % n);
  }

  protected escape(event: Event): void {
    if (!this.shown()) return;
    event.stopPropagation();
    this.open.set(false);
  }

  protected enter(event: Event): void {
    event.preventDefault();
    const chosen = this.shown() ? this.items()[this.active()] : undefined;
    if (chosen) this.choose(chosen);
    else this.add();
  }

  protected choose(item: Suggestion): void {
    if (item.kind === 'key') {
      if (item.present) return;
      this.draft.set(`${item.key}=`);
      this.active.set(-1);
      return;
    }
    this.draft.set(`${item.key}=${item.value}`);
    this.add();
  }

  private add(): void {
    const [name, ...rest] = this.draft().split('=');
    const key = name?.trim() ?? '';
    const val = rest.join('=').trim();
    if (!key || !val) return;
    this.value.update((tags) => [...tags, { name: key, value: val }]);
    this.draft.set('');
    this.active.set(-1);
  }

  protected removeLast(): void {
    if (this.draft() === '' && this.value().length > 0)
      this.value.update((tags) => tags.slice(0, -1));
  }

  protected removeAt(index: number): void {
    this.value.update((tags) => tags.filter((_, i) => i !== index));
  }
}
