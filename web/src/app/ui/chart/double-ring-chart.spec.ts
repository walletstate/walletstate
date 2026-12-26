import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DoubleRing, type RingGroup, type RingMark, doubleRing } from './double-ring-chart';

const points = (path: string) =>
  [...path.matchAll(/(?:[ML]|[01] )(-?[\d.]+ -?[\d.]+)(?=[ALZ])/g)].map((m) => m[1]!);

/** The turn of a point, from the top clockwise. */
const turn = (point: string) => {
  const [x = 0, y = 0] = point.split(' ').map(Number);
  return (Math.atan2(x - 100, 100 - y) / (2 * Math.PI) + 1) % 1;
};

const edges = (path: string) => {
  const [from, to] = points(path);
  return [turn(from!), turn(to!) || 1];
};

const groups: readonly RingGroup[] = [
  {
    id: 'a',
    part: 1,
    opens: true,
    parts: [
      { id: 'x', amount: '6', opens: true },
      { id: 'y', amount: '1', opens: false },
    ],
  },
  { id: 'b', part: null, opens: false, parts: [{ id: 'rest', amount: '3', opens: false }] },
];

@Component({
  imports: [DoubleRing],
  template: `
    <ws-double-ring [groups]="groups" [(marked)]="marked" (opened)="opened.push($event)"
      ><b>10 ₴</b></ws-double-ring
    >
  `,
})
class Host {
  readonly groups = groups;
  readonly marked = signal<RingMark | null>(null);
  readonly opened: RingMark[] = [];
}

describe('doubleRing', () => {
  it('Edges of the rings: an inner sector spans exactly its outer ones, a tiny one included', () => {
    const drawn = doubleRing([['1'], ['1000', '0.5'], ['300']]);
    for (const group of drawn) {
      const [from, to] = edges(group.path);
      const first = edges(group.parts[0]!);
      const last = edges(group.parts.at(-1)!);
      expect(first[0]).toBeCloseTo(from!, 3);
      expect(last[1]).toBeCloseTo(to!, 3);
    }
    const [from, to] = edges(drawn[0]!.path);
    expect((to! - from!) * 360).toBeGreaterThan(2.9);
  });

  it('draws one sector as a full circle on both rings', () => {
    const [only] = doubleRing([['5']]);
    expect(only!.path.match(/Z/g)).toHaveLength(2);
    expect(only!.parts[0]!.match(/Z/g)).toHaveLength(2);
  });
});

describe('ws-double-ring', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const slices = () => [...el.querySelectorAll('.ring-slice')];
    const marked = () => slices().map((s) => s.classList.contains('is-marked'));
    return { fixture, el, slices, marked };
  }

  it('is hidden from screen readers, has no tab stop and links only what opens', async () => {
    const { el, slices } = await setup();
    const ring = el.querySelector('ws-double-ring')!;
    expect(ring.getAttribute('aria-hidden')).toBe('true');
    expect(ring.querySelectorAll('[tabindex]')).toHaveLength(0);
    expect(slices().map((s) => s.classList.contains('is-link'))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(slices()[3]!.getAttribute('class')).toContain('is-part-rest');
  });

  it('Marking a group: its inner sector and every outer one; a part marks its group', async () => {
    const { fixture, slices, marked } = await setup();
    slices()[0]!.dispatchEvent(new Event('pointerenter'));
    await fixture.whenStable();
    expect(marked()).toEqual([true, true, true, false, false]);
    slices()[2]!.dispatchEvent(new Event('pointerenter'));
    await fixture.whenStable();
    expect(marked()).toEqual([true, false, true, false, false]);
    slices()[4]!.dispatchEvent(new Event('pointerenter'));
    await fixture.whenStable();
    expect(fixture.componentInstance.marked()).toEqual({ group: 'b', part: null });
  });

  it('opens a sector that has a page', async () => {
    const { fixture, slices } = await setup();
    for (const slice of slices()) slice.dispatchEvent(new MouseEvent('click'));
    expect(fixture.componentInstance.opened).toEqual([
      { group: 'a', part: null },
      { group: 'a', part: 'x' },
    ]);
  });
});
