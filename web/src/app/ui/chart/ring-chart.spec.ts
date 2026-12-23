import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { RingChart, type RingSlice, ringPaths } from './ring-chart';

const slice = (id: string, amount: string, more: Partial<RingSlice> = {}): RingSlice => ({
  id,
  amount,
  part: 1,
  opens: true,
  ...more,
});

@Component({
  imports: [RingChart],
  template: `
    <ws-ring-chart [slices]="slices()" [(marked)]="marked" (opened)="opened.push($event)"
      ><b>10 000 ₴</b></ws-ring-chart
    >
  `,
})
class Host {
  readonly slices = signal<readonly RingSlice[]>([
    slice('home', '7500'),
    slice('food', '2000', { part: 2 }),
    slice('rest', '500', { part: null, opens: false }),
  ]);
  readonly marked = signal<string | null>(null);
  readonly opened: string[] = [];
}

/** The points a path goes through, in its order. */
const points = (path: string) =>
  [...path.matchAll(/(?:[ML]|[01] )(-?[\d.]+ -?[\d.]+)(?=[ALZ])/g)].map((m) => m[1]);

describe('ringPaths', () => {
  it('goes clockwise from the top, each slice from the end of the one before', () => {
    const [first, second] = ringPaths(['7500', '2500']);
    expect(points(first!)).toEqual(['100.00 2.00', '2.00 100.00', '32.00 100.00', '100.00 32.00']);
    expect(points(second!)).toEqual(['2.00 100.00', '100.00 2.00', '100.00 32.00', '32.00 100.00']);
  });

  it('takes the long way round only for a slice over a half', () => {
    const large = (path: string) => /A98 98 0 ([01]) 1/.exec(path)![1];
    expect(ringPaths(['7500', '2500']).map(large)).toEqual(['1', '0']);
    expect(ringPaths(['1', '1']).map(large)).toEqual(['0', '0']);
  });

  it('draws one slice as a whole ring', () => {
    const paths = ringPaths(['120.50']);
    expect(paths).toHaveLength(1);
    expect(paths[0]!.match(/M/g)).toHaveLength(2);
    expect(paths[0]!.match(/A98 98 0 1 1/g)).toHaveLength(2);
    expect(paths[0]!.match(/A68 68 0 1 0/g)).toHaveLength(2);
  });

  it('draws a tiny slice as about three degrees, so that the gaps leave some of it', () => {
    const [, tiny] = ringPaths(['1000000', '0.01']);
    const [x, y] = points(tiny!)[0]!.split(' ').map(Number);
    const degrees = (Math.atan2(100 - x!, 100 - y!) * 180) / Math.PI;
    expect(degrees).toBeGreaterThan(2.8);
    expect(degrees).toBeLessThan(3.1);
  });
});

describe('RingChart', () => {
  function mount() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const ring = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ring')!;
    return { fixture, ring, paths: Array.from(ring.querySelectorAll('path')) };
  }

  it('colours the slices by rank and is not read or focused', () => {
    const { ring, paths } = mount();
    expect(paths.map((p) => [...p.classList].sort().join(' '))).toEqual([
      'is-link is-part-1 ring-slice',
      'is-link is-part-2 ring-slice',
      'is-part-rest ring-slice',
    ]);
    expect(ring.getAttribute('aria-hidden')).toBe('true');
    expect(ring.querySelectorAll('[tabindex], a, button')).toHaveLength(0);
    expect(ring.querySelector('.ring-middle')!.textContent?.trim()).toBe('10 000 ₴');
  });

  it('marks the slice pointed at, and the one the page marks', () => {
    const { fixture, ring, paths } = mount();
    paths[1]!.dispatchEvent(new Event('pointerenter'));
    fixture.detectChanges();
    expect(fixture.componentInstance.marked()).toBe('food');
    expect(ring.classList).toContain('is-marked');
    expect(paths.map((p) => p.classList.contains('is-marked'))).toEqual([false, true, false]);
    paths[1]!.dispatchEvent(new Event('pointerleave'));
    fixture.detectChanges();
    expect(ring.classList).not.toContain('is-marked');
    fixture.componentInstance.marked.set('home');
    fixture.detectChanges();
    expect(paths[0]!.classList).toContain('is-marked');
    fixture.componentInstance.marked.set('gone');
    fixture.detectChanges();
    expect(ring.classList).not.toContain('is-marked');
  });

  it('opens a slice that opens something', () => {
    const { fixture, paths } = mount();
    for (const path of paths) path.dispatchEvent(new Event('click'));
    expect(fixture.componentInstance.opened).toEqual(['home', 'food']);
  });
});
