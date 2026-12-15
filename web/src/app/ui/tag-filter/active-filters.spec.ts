import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { ActiveFilters, type ActiveFilter } from './active-filters';

@Component({ selector: 'ws-tag-filter', template: `<button type="button">Tag</button>` })
class TagFilterStub {}

@Component({
  selector: 'ws-active-filters-host',
  imports: [ActiveFilters, TagFilterStub],
  template: `<ws-tag-filter /><ws-active-filters
      [filters]="filters()"
      (remove)="removed.push($event)"
      (resetAll)="resets = resets + 1"
    />`,
})
class Host {
  readonly filters = signal<readonly ActiveFilter[]>([]);
  readonly removed: string[] = [];
  resets = 0;
}

describe('ws-active-filters', () => {
  let fixture: ComponentFixture<Host>;
  const chips = () => Array.from(document.querySelectorAll('.filter-chip'));
  const resetButton = () =>
    Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Скинути все'),
    );
  const show = (...filters: ActiveFilter[]) => {
    fixture.componentInstance.filters.set(filters);
    fixture.detectChanges();
  };
  const owner = { id: 'tag:owner=A', name: 'Tag', text: 'owner=A' };
  const bank = { id: 'tag:bank=monobank', name: 'Tag', text: 'bank=monobank' };

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('shows nothing without a filter', () => {
    expect(document.querySelector('.active-filters')).toBeNull();
  });

  it('shows a chip for an active filter, with a named remove button and no reset', () => {
    show(owner);
    expect(chips()).toHaveLength(1);
    expect(chips()[0]!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Tag: owner=A');
    expect(chips()[0]!.querySelector('button')!.getAttribute('aria-label')).toBe(
      'Прибрати фільтр Tag: owner=A',
    );
    expect(resetButton()).toBeUndefined();
  });

  it('reports the filter whose chip is removed', () => {
    show(owner);
    chips()[0]!.querySelector('button')!.click();
    expect(fixture.componentInstance.removed).toEqual(['tag:owner=A']);
  });

  it('offers «Reset all» from two chips', () => {
    show(owner, bank);
    expect(chips()).toHaveLength(2);
    resetButton()!.click();
    expect(fixture.componentInstance.resets).toBe(1);
  });

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('moves focus to the next chip after one is removed', async () => {
    show(owner, bank);
    chips()[0]!.querySelector('button')!.click();
    show(bank);
    await settle();
    expect(document.activeElement).toBe(chips()[0]!.querySelector('button'));
  });

  it("moves focus to the toolbar's tag button after the last chip is removed", async () => {
    show(owner);
    chips()[0]!.querySelector('button')!.click();
    show();
    await settle();
    expect(document.activeElement).toBe(document.querySelector('ws-tag-filter button'));
  });

  it('moves focus to the tag button after «Reset all»', async () => {
    show(owner, bank);
    resetButton()!.click();
    show();
    await settle();
    expect(document.activeElement).toBe(document.querySelector('ws-tag-filter button'));
  });
});
