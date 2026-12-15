import { booleanAttribute, Component, computed, input, model, signal } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import { maxKeywordLength, maxKeywords } from '../../core/icons/icon-text';

/**
 * Keywords as tags: Enter or a comma adds the typed word, Backspace on an empty input removes the last one. A
 * word is at most `maxWordLength` characters and there are at most `maxWords`; a repeat (ignoring case) is dropped.
 */
@Component({
  selector: 'ws-keyword-input',
  template: `
    <div class="tag-input">
      @for (word of value(); track $index) {
        <span class="tag"
          >{{ word }}
          <button
            type="button"
            class="tag-remove"
            [attr.aria-label]="removeLabel(word)"
            (click)="removeAt($index)"
          >
            ×
          </button></span
        >
      }
      <input
        [attr.id]="inputId()"
        [value]="draft()"
        [disabled]="disabled() || full()"
        [attr.maxlength]="maxWordLength()"
        [attr.aria-label]="label()"
        (input)="typed($event)"
        (keydown.enter)="add($event)"
        (keydown.backspace)="removeLast()"
        (blur)="commit()"
      />
    </div>
  `,
})
export class KeywordInput implements FormValueControl<readonly string[]> {
  readonly value = model<readonly string[]>([]);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly label = input.required<string>();
  readonly inputId = input<string>();
  readonly maxWords = input(maxKeywords);
  readonly maxWordLength = input(maxKeywordLength);

  protected readonly full = computed(() => this.value().length >= this.maxWords());

  protected readonly draft = signal('');

  protected removeLabel(word: string): string {
    return $localize`:@@keywords.remove:Remove “${word}:word:”`;
  }

  protected typed(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    if (!text.includes(',')) {
      this.draft.set(text);
      return;
    }
    const parts = text.split(',');
    const rest = parts.pop() ?? '';
    parts.forEach((p) => this.push(p));
    this.draft.set(rest);
    (event.target as HTMLInputElement).value = rest;
  }

  protected add(event: Event): void {
    event.preventDefault();
    this.commit();
  }

  protected commit(): void {
    this.push(this.draft());
    this.draft.set('');
  }

  private push(text: string): void {
    const word = text.trim().slice(0, this.maxWordLength());
    if (!word || this.full()) return;
    const known = word.toLocaleLowerCase('uk-UA');
    if (this.value().some((w) => w.toLocaleLowerCase('uk-UA') === known)) return;
    this.value.update((words) => [...words, word]);
  }

  protected removeLast(): void {
    if (this.draft() === '' && this.value().length > 0)
      this.value.update((words) => words.slice(0, -1));
  }

  protected removeAt(index: number): void {
    this.value.update((words) => words.filter((_, i) => i !== index));
  }
}
