import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { OwnScroll } from './own-scroll';

@Component({ imports: [OwnScroll], template: `<aside wsOwnScroll></aside>` })
class Host {}

describe('wsOwnScroll', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('marks the element only while its content does not fit', async () => {
    let resized: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const fixture = TestBed.createComponent(Host);
    const aside = (fixture.nativeElement as HTMLElement).querySelector('aside')!;
    let content = 100;
    Object.defineProperty(aside, 'clientHeight', { get: () => 100 });
    Object.defineProperty(aside, 'scrollHeight', { get: () => content });
    await fixture.whenStable();
    for (const [height, marked] of [
      [100, false],
      [300, true],
      [100, false],
    ] as const) {
      content = height;
      resized();
      await fixture.whenStable();
      expect(aside.classList.contains('is-scrolling')).toBe(marked);
    }
  });
});
