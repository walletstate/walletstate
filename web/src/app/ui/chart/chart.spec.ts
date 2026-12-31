import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { SeriesStep, TrendShow } from '../../api/generated';
import { BarChart, type BarPoint } from './bar-chart';
import { LineChart, type LinePoint } from './line-chart';

const uah = { type: 'fiat', ticker: 'UAH', symbol: '₴' };

const months: readonly BarPoint[] = [
  { from: '2026-10-01', to: '2026-10-31', complete: true, income: '40000', expenses: '30000' },
  { from: '2026-11-01', to: '2026-11-30', complete: true, income: '61102.3', expenses: '54260' },
  { from: '2026-12-01', to: '2026-12-13', complete: false, income: '66744.6', expenses: '49335.5' },
];

const worth: readonly LinePoint[] = [
  { from: '2026-10-01', to: '2026-10-31', complete: true, total: '452480' },
  { from: '2026-11-01', to: '2026-11-30', complete: true, total: '460000' },
  { from: '2026-12-01', to: '2026-12-13', complete: false, total: '476580' },
];

@Component({
  imports: [BarChart, LineChart],
  template: `
    <ws-bar-chart
      heading="Доходи й витрати"
      [points]="bars()"
      [step]="step()"
      [asset]="asset"
      [(marked)]="marked"
    >
      <span chartControls id="controls">керування</span>
      <span chartFoot id="foot">примітка</span>
    </ws-bar-chart>
    <ws-line-chart
      heading="Чиста вартість"
      [points]="line()"
      opening="440000"
      [step]="step()"
      [asset]="asset"
    />
  `,
})
class Host {
  protected readonly asset = uah;
  readonly bars = signal<readonly BarPoint[]>(months);
  readonly line = signal<readonly LinePoint[]>(worth);
  readonly step = signal<SeriesStep>('month');
  readonly marked = signal<number | null>(null);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return fixture;
}

const plots = () => Array.from(document.querySelectorAll<HTMLElement>('.chart-plot'));
const press = (el: HTMLElement, key: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
/** The words of an element as a reader meets them: the texts of its nodes, one space between. */
const words = (el: Element | null | undefined): string => {
  const out: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.replace(/\s+/g, ' ').trim();
      if (text) out.push(text);
    } else node.childNodes.forEach(walk);
  };
  if (el) walk(el);
  return out.join(' ');
};
const parts = words;
const readout = (n: number) => parts(document.querySelectorAll('.chart-readout')[n]);

describe('charts', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('draws a pair of bars per step with an outline for the unfinished one, and names itself', () => {
    mount();
    const [bars] = plots();
    expect(bars?.getAttribute('aria-label')).toBe(
      'Доходи й витрати по місяцях, 1 жовтня – 13 грудня 2026',
    );
    expect(bars?.getAttribute('tabindex')).toBe('0');
    expect(bars?.querySelectorAll('.chart-bar.is-income')).toHaveLength(3);
    expect(bars?.querySelectorAll('.chart-bar.is-partial')).toHaveLength(2);
    expect(
      Array.from(bars?.querySelectorAll('.chart-tick') ?? []).map((t) => t.textContent?.trim()),
    ).toContain('гру');
    expect(document.querySelector('#controls')).not.toBeNull();
    expect(document.querySelector('#foot')).not.toBeNull();
  });

  it('Reading a chart by keyboard: the arrows move the marked step and its dates and amounts are read out', () => {
    const fixture = mount();
    const [bars] = plots();
    expect(readout(0)).toBe('Доходи Витрати Неповний період');
    expect(document.querySelector('.chart-readout')?.getAttribute('aria-live')).toBe('polite');

    bars!.dispatchEvent(new FocusEvent('focus'));
    fixture.detectChanges();
    expect(readout(0)).toBe(
      '1–13 грудня 2026 неповний Доходи 66 744,60 ₴ Витрати 49 335,50 ₴ Результат +17 409,10 ₴',
    );
    expect(fixture.componentInstance.marked()).toBe(2);

    press(bars!, 'ArrowLeft');
    fixture.detectChanges();
    expect(readout(0)).toBe(
      '1–30 листопада 2026 Доходи 61 102,30 ₴ Витрати 54 260,00 ₴ Результат +6 842,30 ₴',
    );
    expect(bars?.querySelector('.chart-band')).not.toBeNull();

    press(bars!, 'Home');
    fixture.detectChanges();
    expect(readout(0)).toContain('1–31 жовтня 2026');
    press(bars!, 'ArrowRight');
    fixture.detectChanges();
    expect(readout(0)).toContain('1–30 листопада 2026');
    press(bars!, 'End');
    press(bars!, 'ArrowRight');
    fixture.detectChanges();
    expect(readout(0)).toContain('1–13 грудня 2026');

    press(bars!, 'Escape');
    fixture.detectChanges();
    expect(fixture.componentInstance.marked()).toBeNull();
    expect(readout(0)).toBe('Доходи Витрати Неповний період');
  });

  it('Reading a chart by keyboard: the line reads the value at the end of the step', () => {
    const fixture = mount();
    const line = plots()[1]!;
    press(line, 'Home');
    fixture.detectChanges();
    expect(readout(1)).toBe('31 жовтня 2026 452 480,00 ₴');
    press(line, 'End');
    fixture.detectChanges();
    expect(readout(1)).toBe('13 грудня 2026 неповний 476 580,00 ₴');
    expect(line.querySelectorAll('.chart-dot.is-partial')).toHaveLength(1);
    expect(line.querySelector('.chart-cross')).not.toBeNull();
  });

  it('marks a step on a tap and keeps it when the pointer leaves', () => {
    const fixture = mount();
    const [bars] = plots();
    bars!.getBoundingClientRect = () => ({ left: 0, width: 640, top: 0, height: 260 }) as DOMRect;
    bars!.dispatchEvent(new MouseEvent('click', { clientX: 70, bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.marked()).toBe(0);
    bars!.dispatchEvent(new PointerEvent('pointermove', { clientX: 600, bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.marked()).toBe(2);
    bars!.dispatchEvent(new PointerEvent('pointerleave'));
    fixture.detectChanges();
    expect(fixture.componentInstance.marked()).toBe(0);
  });

  it('The same figures as a table: every step is a row with its dates, the unfinished one marked, and a total', () => {
    const fixture = mount();
    const toggle = document.querySelector<HTMLButtonElement>('ws-bar-chart .chart-head button')!;
    expect(toggle.textContent?.trim()).toBe('Показати таблицею');
    toggle.click();
    fixture.detectChanges();
    expect(document.querySelector('ws-bar-chart .chart-plot')).toBeNull();
    const rows = Array.from(document.querySelectorAll('ws-bar-chart .chart-table tbody tr')).map(
      (tr) => parts(tr),
    );
    expect(rows).toEqual([
      'Жовтень 2026 40 000,00 ₴ 30 000,00 ₴ +10 000,00 ₴',
      'Листопад 2026 61 102,30 ₴ 54 260,00 ₴ +6 842,30 ₴',
      'Грудень 2026 неповний 66 744,60 ₴ 49 335,50 ₴ +17 409,10 ₴',
    ]);
    expect(words(document.querySelector('ws-bar-chart .chart-table tfoot'))).toBe(
      'Разом 167 846,90 ₴ 133 595,50 ₴ +34 251,40 ₴',
    );
    expect(
      Array.from(document.querySelectorAll('ws-bar-chart .chart-table thead th')).map((t) =>
        t.textContent?.trim(),
      ),
    ).toEqual(['Місяць', 'Доходи', 'Витрати', 'Результат']);
    expect(toggle.textContent?.trim()).toBe('Показати графіком');
    toggle.click();
    fixture.detectChanges();
    expect(document.querySelector('ws-bar-chart .chart-plot')).not.toBeNull();
  });

  it('The same figures as a table: the line has the value at the end of each step', () => {
    const fixture = mount();
    document.querySelector<HTMLButtonElement>('ws-line-chart .chart-head button')!.click();
    fixture.detectChanges();
    const rows = Array.from(document.querySelectorAll('ws-line-chart .chart-table tbody tr')).map(
      (tr) => parts(tr),
    );
    expect(rows).toEqual([
      'Жовтень 2026 452 480,00 ₴',
      'Листопад 2026 460 000,00 ₴',
      'Грудень 2026 неповний 476 580,00 ₴',
    ]);
  });

  it('clears a mark that no step is left for, and draws without steps', () => {
    const fixture = mount();
    press(plots()[0]!, 'End');
    fixture.detectChanges();
    expect(fixture.componentInstance.marked()).toBe(2);
    fixture.componentInstance.bars.set(months.slice(0, 1));
    fixture.detectChanges();
    expect(fixture.componentInstance.marked()).toBeNull();
    fixture.componentInstance.bars.set([]);
    fixture.componentInstance.line.set([]);
    fixture.detectChanges();
    expect(document.querySelectorAll('.chart-bar')).toHaveLength(0);
  });

  describe('inside a card', () => {
    @Component({
      imports: [BarChart, LineChart],
      template: `
        <div class="dash-card-body">
          <ws-bar-chart
            [framed]="false"
            heading="Кафе"
            [points]="bars"
            step="month"
            [asset]="asset"
            [show]="show()"
            [(table)]="table"
          />
          <ws-line-chart
            [framed]="false"
            heading="Рух"
            [points]="line"
            opening="440000"
            step="month"
            [asset]="asset"
          />
        </div>
      `,
    })
    class Inside {
      protected readonly asset = uah;
      protected readonly bars = months;
      protected readonly line = worth;
      readonly show = signal<TrendShow>('Both');
      readonly table = signal(false);
    }

    function inside() {
      const fixture = TestBed.createComponent(Inside);
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
      return fixture;
    }

    it('has no heading and no frame, is named by the card and keeps the toggle in the bar beside the readout', () => {
      inside();
      for (const chart of Array.from(document.querySelectorAll('ws-bar-chart, ws-line-chart'))) {
        expect(chart.classList.contains('dash-chart')).toBe(true);
        expect(chart.classList.contains('card')).toBe(false);
        expect(chart.querySelector('.chart-head')).toBeNull();
        const bar = chart.querySelector('.dash-chart-bar');
        expect(bar?.querySelector('.chart-readout')).not.toBeNull();
        expect(bar?.querySelector('button.icon-btn')?.getAttribute('aria-label')).toBe(
          'Показати таблицею',
        );
      }
      expect(plots()[0]?.getAttribute('aria-label')).toContain('Кафе');
    });

    it('Bars of expenses alone: marking a month, then the table shows only the expenses', () => {
      const fixture = inside();
      fixture.componentInstance.show.set('Expenses');
      fixture.detectChanges();
      press(plots()[0]!, 'End');
      fixture.detectChanges();
      const readout = words(document.querySelector('ws-bar-chart .chart-readout'));
      expect(readout).toContain('Витрати');
      expect(readout).not.toContain('Доходи');
      expect(readout).not.toContain('Результат');
      document.querySelector<HTMLButtonElement>('ws-bar-chart .dash-chart-bar button')!.click();
      fixture.detectChanges();
      const head = words(document.querySelector('ws-bar-chart .chart-table thead'));
      expect(head).toContain('Витрати');
      expect(head).not.toContain('Доходи');
      expect(head).not.toContain('Результат');
      expect(document.querySelectorAll('ws-bar-chart .chart-table tbody tr')).toHaveLength(3);
    });

    it('Bars of the result: the readout has the result alone, the table what it is made of with totals', () => {
      const fixture = inside();
      fixture.componentInstance.show.set('Result');
      fixture.detectChanges();
      const chart = document.querySelector('ws-bar-chart')!;
      expect(chart.querySelectorAll('.chart-bar.is-result')).toHaveLength(3);
      expect(chart.querySelectorAll('.chart-bar.is-income, .chart-bar.is-expenses')).toHaveLength(
        0,
      );
      expect(words(chart.querySelector('.chart-readout'))).toBe('Результат Неповний період');
      press(plots()[0]!, 'Home');
      fixture.detectChanges();
      const readout = words(chart.querySelector('.chart-readout'));
      expect(readout).toContain('Результат');
      expect(readout).toMatch(/\+10\s?000,00/);
      expect(readout).not.toContain('Доходи');
      expect(readout).not.toContain('Витрати');
      chart.querySelector<HTMLButtonElement>('.dash-chart-bar button')!.click();
      fixture.detectChanges();
      expect(words(chart.querySelector('.chart-table thead'))).toBe(
        'Місяць Доходи Витрати Результат',
      );
      expect(words(chart.querySelector('.chart-table tfoot'))).toMatch(/\+34\s?251,40/);
    });

    it('keeps the readout in place while a point is marked, as a legend when none is', () => {
      const fixture = inside();
      const readout = () => document.querySelector('ws-bar-chart .chart-readout')!;
      expect(readout().classList.contains('is-legend')).toBe(true);
      expect(readout().classList.contains('is-pair')).toBe(true);
      press(plots()[0]!, 'End');
      fixture.detectChanges();
      expect(readout().classList.contains('is-pair')).toBe(true);
      expect(readout().getAttribute('aria-live')).toBe('polite');
    });
  });
});

describe('a line with steps without a value', () => {
  @Component({
    imports: [LineChart],
    template: `<ws-line-chart heading="Ціна" [points]="days" step="day" [asset]="asset" />`,
  })
  class Gappy {
    protected readonly asset = uah;
    protected readonly days: LinePoint[] = [
      { from: '2026-12-07', to: '2026-12-07', complete: true, total: '100' },
      { from: '2026-12-08', to: '2026-12-08', complete: true, total: null },
      { from: '2026-12-09', to: '2026-12-09', complete: true, total: null },
      { from: '2026-12-10', to: '2026-12-10', complete: true, total: '110' },
    ];
  }

  it('Steps without a value: dashed at the last one, skipped by the arrows and left out of the table', () => {
    const fixture = TestBed.createComponent(Gappy);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const plot = () => document.querySelector<HTMLElement>('ws-line-chart .chart-plot')!;
    const read = () => document.querySelector('ws-line-chart .chart-readout')!.textContent!;
    const gap = document.querySelector('ws-line-chart .chart-gap')!.getAttribute('d')!;
    expect(gap).toMatch(/^M[\d.]+ ([\d.]+)H[\d.]+V[\d.]+$/);

    press(plot(), 'Home');
    fixture.detectChanges();
    expect(read()).toContain('7 грудня');
    press(plot(), 'ArrowRight');
    fixture.detectChanges();
    expect(read()).toContain('10 грудня');

    document.querySelector<HTMLButtonElement>('ws-line-chart .chart-head button')!.click();
    fixture.detectChanges();
    expect(document.querySelectorAll('ws-line-chart .chart-table tbody tr')).toHaveLength(2);
    fixture.nativeElement.remove();
  });
});
