import { Component, booleanAttribute, input, output } from '@angular/core';

/** A key=value tag; with `link` it is a real button that applies itself as a filter (`apply`). */
@Component({
  selector: 'ws-tag',
  template: `
    @if (link()) {
      <button
        type="button"
        class="tag tag-link"
        [attr.aria-label]="label() || null"
        [disabled]="disabledHint() !== null"
        [attr.title]="disabledHint()"
        (click)="apply.emit()"
      >
        <b>{{ name() }}</b>{{ value() }}
      </button>
    } @else {
      <b>{{ name() }}</b>{{ value() }}
      @if (removable()) {
        <button
          type="button"
          class="tag-remove"
          i18n-aria-label="@@tag.remove"
          aria-label="Remove"
          (click)="remove.emit()"
        >
          ×
        </button>
      }
    }
  `,
  host: { '[class.tag]': '!link()', '[style.display]': 'link() ? "contents" : null' },
})
export class Tag {
  readonly name = input.required<string>();
  readonly value = input.required<string>();
  readonly removable = input(false, { transform: booleanAttribute });
  readonly link = input(false, { transform: booleanAttribute });
  /** The accessible name of a link tag, e.g. «Entries with the tag trip=lviv». */
  readonly label = input<string>();
  /** Why a link tag cannot be applied now; a text makes it disabled and is its title. */
  readonly disabledHint = input<string | null>(null);
  readonly remove = output();
  readonly apply = output();
}
