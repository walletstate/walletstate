import { Component, type ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { startAfterChange } from './start-after-change';

@Component({
  selector: 'ws-test-page',
  template: `<main class="scroll-area"><div #page></div></main>`,
})
class TestPage {
  readonly page = viewChild<ElementRef<HTMLElement>>('page');
  readonly column = signal(true);
  readonly filter = signal<{ accounts: string[] }>({ accounts: [] });

  constructor() {
    startAfterChange(() => this.page(), this.column, this.filter);
  }
}

describe('startAfterChange', () => {
  async function scrolled() {
    const fixture = TestBed.createComponent(TestPage);
    await fixture.whenStable();
    const area = (fixture.nativeElement as HTMLElement).querySelector('main')!;
    area.scrollTop = 500;
    return { fixture, page: fixture.componentInstance, area };
  }

  it('goes to the start when the filter changes', async () => {
    const { fixture, page, area } = await scrolled();
    page.filter.set({ accounts: ['1'] });
    await fixture.whenStable();
    expect(area.scrollTop).toBe(0);
  });

  it('stays for an equal filter and while the filters are not a column', async () => {
    const { fixture, page, area } = await scrolled();
    page.filter.set({ accounts: [] });
    await fixture.whenStable();
    expect(area.scrollTop).toBe(500);
    page.column.set(false);
    page.filter.set({ accounts: ['1'] });
    await fixture.whenStable();
    expect(area.scrollTop).toBe(500);
    page.column.set(true);
    await fixture.whenStable();
    expect(area.scrollTop).toBe(500);
  });
});
