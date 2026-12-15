import { provideHttpClient } from '@angular/common/http';
import { ApplicationRef, Component, computed, inject, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { TagsApi } from '../../api/generated';
import type { CheckGroup } from '../../core/ledger-filter/check-nodes';
import {
  type LedgerFilter,
  emptyLedgerFilter,
  ledgerFilterCount,
} from '../../core/ledger-filter/ledger-filter';
import { FilterSheets } from './filter-sheet';
import { FiltersButton } from './filters-button';
import { AllDimensions } from './ledger-filter';

const accounts: CheckGroup[] = [{ label: null, nodes: [{ id: '11', label: 'Mono Black (A)' }] }];

@Component({
  imports: [FiltersButton],
  template: `<ws-filters-button [count]="count()" (pressed)="open()" />`,
})
class Screen {
  private readonly sheets = inject(FilterSheets);
  readonly filter = signal<LedgerFilter>(emptyLedgerFilter);
  readonly count = computed(() => ledgerFilterCount(this.filter()));

  open(): void {
    this.sheets.open({
      filter: this.filter,
      dimensions: AllDimensions,
      trees: signal({ accounts }),
      tagKinds: ['Entry', 'Posting'],
      change: (filter) => this.filter.set(filter),
    });
  }
}

const settle = async () => {
  await TestBed.inject(ApplicationRef).whenStable();
  await new Promise((resolve) => setTimeout(resolve, 50));
};
const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

describe('ws-filter-sheet', () => {
  let fixture: ComponentFixture<Screen>;
  let screen: Screen;
  const root = () => fixture.nativeElement as HTMLElement;
  const trigger = () => root().querySelector<HTMLButtonElement>('button.filters-btn')!;
  const sheet = () => document.querySelector<HTMLElement>('.filter-sheet');
  const sheetButton = (label: string) =>
    Array.from(sheet()!.querySelectorAll('button')).find((b) => text(b).startsWith(label));
  const press = async () => {
    trigger().focus();
    trigger().click();
    await settle();
    fixture.detectChanges();
  };
  const escape = () =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );

  const create = async (phone: boolean) => {
    vi.stubGlobal('matchMedia', () => ({
      matches: phone,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: TagsApi, useValue: { listTags: () => of([]) } }],
    });
    fixture = TestBed.createComponent(Screen);
    screen = fixture.componentInstance;
    document.body.append(root());
    await fixture.whenStable();
  };

  afterEach(() => {
    root().remove();
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove());
    vi.unstubAllGlobals();
  });

  describe('on a laptop', () => {
    beforeEach(() => create(false));

    it('has the button «Фільтри» with a badge only while a value is active', async () => {
      expect(text(trigger())).toBe('Фільтри');
      screen.filter.set({ ...emptyLedgerFilter, period: 'this-month', accounts: ['11'] });
      fixture.detectChanges();
      expect(text(trigger())).toBe('Фільтри2');
      expect(root().querySelector('.filters-badge')!.textContent).toBe('2');
    });

    it('opens a side sheet with the panel and «Готово», keeping focus inside', async () => {
      await press();
      expect(sheet()!.classList).toContain('filter-sheet-side');
      expect(sheet()!.classList).not.toContain('filter-sheet-bottom');
      expect(sheet()!.querySelector('.sheet-grab')).toBeNull();
      expect(text(sheet()!.querySelector('h2')!)).toBe('Фільтри');
      expect(sheet()!.querySelector('.filter-sheet-scroll .filter-panel')).toBeTruthy();
      // The panel's own heading is not repeated inside the sheet.
      expect(sheet()!.querySelectorAll('h2').length).toBe(1);
      expect(sheetButton('Готово')).toBeTruthy();
      const container = document.querySelector('.cdk-dialog-container')!;
      expect(container.getAttribute('aria-modal')).toBe('true');
      expect(container.getAttribute('aria-label')).toBe('Фільтри');
      expect(container.contains(document.activeElement)).toBe(true);
      expect(document.querySelector('.cdk-overlay-backdrop')).toBeTruthy();
    });

    it('focuses the sheet, not the search field, when it opens', async () => {
      await press();
      const container = document.querySelector('.cdk-dialog-container')!;
      expect(document.activeElement).toBe(container);
      expect(document.activeElement?.tagName).not.toBe('INPUT');
    });

    it('applies changes while open and resets from its own heading', async () => {
      await press();
      Array.from(sheet()!.querySelectorAll<HTMLElement>('.period-opt'))
        .find((o) => text(o) === 'Цей рік')!
        .click();
      await settle();
      expect(screen.filter().period).toBe('this-year');
      fixture.detectChanges();
      expect(text(trigger())).toBe('Фільтри1');
      expect(sheetButton('Скинути')).toBeTruthy();
      sheetButton('Скинути')!.click();
      await settle();
      expect(screen.filter()).toEqual(emptyLedgerFilter);
      expect(sheetButton('Скинути')).toBeUndefined();
    });

    it('closes with «Готово» and returns focus to «Фільтри»', async () => {
      await press();
      sheetButton('Готово')!.click();
      await settle();
      expect(sheet()).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });

    it('closes with Esc and returns focus to «Фільтри»', async () => {
      await press();
      escape();
      await settle();
      expect(sheet()).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });

    it('closes with the close button and with a tap on the scrim', async () => {
      await press();
      sheet()!.querySelector<HTMLButtonElement>('button[aria-label="Закрити"]')!.click();
      await settle();
      expect(sheet()).toBeNull();
      expect(document.activeElement).toBe(trigger());
      await press();
      document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
      await settle();
      expect(sheet()).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });
  });

  describe('on the phone', () => {
    beforeEach(() => create(true));

    it('opens a bottom sheet with a grab, the sections scrolling and «Готово» below', async () => {
      await press();
      expect(sheet()!.classList).toContain('filter-sheet-bottom');
      expect(sheet()!.classList).not.toContain('filter-sheet-side');
      expect(sheet()!.querySelector('.sheet-grab')).toBeTruthy();
      expect(sheet()!.querySelector('button[aria-label="Закрити"]')).toBeNull();
      const done = sheetButton('Готово')!;
      expect(done.classList).toContain('btn-lg');
      expect(done.closest('.filter-sheet-foot')).toBeTruthy();
      expect(sheet()!.querySelector('.filter-sheet-scroll')!.contains(done)).toBe(false);
    });

    it('picks «Цей місяць» and «Готово» closes the sheet with the badge at 1', async () => {
      await press();
      Array.from(sheet()!.querySelectorAll<HTMLElement>('.period-opt'))
        .find((o) => text(o) === 'Цей місяць')!
        .click();
      await settle();
      sheetButton('Готово')!.click();
      await settle();
      fixture.detectChanges();
      expect(sheet()).toBeNull();
      expect(text(trigger())).toBe('Фільтри1');
    });
  });
});
