import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ScrollRegion } from './scroll-region';

@Component({
  imports: [ScrollRegion],
  template: `<div [wsScrollRegion]="rows()" [regionName]="name()"></div>`,
})
class Host {
  readonly rows = signal(1);
  readonly name = signal<string | null>('Витрати');
}

/** jsdom has no layout, so the heights are given: 100 px of room and 40 px for each row. */
async function region(name: string | null) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.name.set(name);
  const div = (fixture.nativeElement as HTMLElement).querySelector('div')!;
  Object.defineProperty(div, 'clientHeight', { get: () => 100 });
  Object.defineProperty(div, 'scrollHeight', {
    get: () => Math.max(100, 40 * fixture.componentInstance.rows()),
  });
  await fixture.whenStable();
  return { div, rows: fixture.componentInstance.rows, settle: () => fixture.whenStable() };
}

const said = (el: Element) => ['tabindex', 'role', 'aria-label'].map((a) => el.getAttribute(a));

describe('wsScrollRegion', () => {
  it('is a named tab stop only while its content does not fit', async () => {
    const { div, rows, settle } = await region('Витрати');
    expect(said(div)).toEqual([null, null, null]);
    rows.set(5);
    await settle();
    expect(said(div)).toEqual(['0', 'group', 'Витрати']);
    rows.set(2);
    await settle();
    expect(said(div)).toEqual([null, null, null]);
  });

  it('without a name is only a tab stop', async () => {
    const { div, rows, settle } = await region(null);
    rows.set(5);
    await settle();
    expect(said(div)).toEqual(['0', null, null]);
  });
});
