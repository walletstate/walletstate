import { Component, computed, input } from '@angular/core';

import { type IconName, Icons } from './icons';

@Component({
  selector: 'ws-icon',
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      [attr.stroke-width]="stroke()"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      @for (shape of shapes(); track $index) {
        @if ('path' in shape) {
          <path [attr.d]="shape.path" />
        } @else if ('circle' in shape) {
          <circle
            [attr.cx]="shape.circle[0]"
            [attr.cy]="shape.circle[1]"
            [attr.r]="shape.circle[2]"
          />
        } @else {
          <rect
            [attr.x]="shape.rect[0]"
            [attr.y]="shape.rect[1]"
            [attr.width]="shape.rect[2]"
            [attr.height]="shape.rect[3]"
            [attr.rx]="shape.rect[4]"
          />
        }
      }
    </svg>
  `,
  host: { style: 'display: contents' },
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(18);
  readonly stroke = input(1.8);

  protected readonly shapes = computed(() => Icons[this.name()]);
}
