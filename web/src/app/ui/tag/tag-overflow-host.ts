import { Directive, ElementRef, afterNextRender, inject } from '@angular/core';

import { TagOverflowScope } from './tag-overflow-scope';

/**
 * Marks the element around a flat list (`.list-box`) as one tabular list: its width decides whether the `ws-tag-overflow`
 * inside measure, with one `ResizeObserver` for the whole list.
 */
@Directive({
  selector: '[wsTagOverflowHost]',
  providers: [TagOverflowScope],
})
export class TagOverflowHost {
  constructor() {
    const scope = inject(TagOverflowScope);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => scope.observe(element));
  }
}
