import { Directive, input } from '@angular/core';

export type ButtonVariant = 'default' | 'primary' | 'soft' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

/** `class="btn …"` of the design system on a native button or link. */
@Directive({
  selector: 'button[wsButton], a[wsButton]',
  host: {
    class: 'btn',
    '[class.btn-primary]': 'variant() === "primary"',
    '[class.btn-soft]': 'variant() === "soft"',
    '[class.btn-ghost]': 'variant() === "ghost"',
    '[class.btn-danger]': 'variant() === "danger"',
    '[class.btn-sm]': 'size() === "sm"',
    '[class.btn-lg]': 'size() === "lg"',
  },
})
export class Button {
  readonly variant = input<ButtonVariant>('default', { alias: 'wsButton' });
  readonly size = input<ButtonSize>('md');
}

/** Square icon button; `label` is required because the button has no text. */
@Directive({
  selector: 'button[wsIconButton]',
  host: { class: 'icon-btn', '[attr.aria-label]': 'label()' },
})
export class IconButton {
  readonly label = input.required<string>();
}
