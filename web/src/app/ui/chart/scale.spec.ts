import { axisLabel, barsLayout, column, lineLayout, niceTicks, thinLabels } from './scale';

describe('chart scale', () => {
  it('picks round ticks that cover the values', () => {
    expect(niceTicks(0, 80_000)).toEqual([0, 20_000, 40_000, 60_000, 80_000]);
    expect(niceTicks(0, 66_744.6)).toEqual([0, 20_000, 40_000, 60_000, 80_000]);
    expect(niceTicks(0, 100_000)).toEqual([0, 25_000, 50_000, 75_000, 100_000]);
    expect(niceTicks(-1_200, 3_000)).toEqual([-2_000, 0, 2_000, 4_000]);
    expect(niceTicks(0.1, 0.4)).toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });

  it('keeps the marked label and thins the others from it', () => {
    const labels = ['лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
    const wide = labels.map((_, i) => 100 + i * 62);
    expect(thinLabels(labels, wide, null)).toEqual(labels);
    const narrow = labels.map((_, i) => 60 + i * 20);
    const thinned = thinLabels(labels, narrow, 2);
    expect(thinned[2]).toBe('вер');
    expect(thinned.filter(Boolean).length).toBeLessThan(labels.length);
    expect(thinLabels(labels, narrow, null)[5]).toBe('гру');
  });

  it('rounds the data end of a bar and squares its start, and draws nothing for no height', () => {
    expect(column(10, 12, 100, 40)).toBe(
      'M10.0 100.0V44.0Q10.0 40.0 14.0 40.0H18.0Q22.0 40.0 22.0 44.0V100.0Z',
    );
    expect(column(10, 12, 100, 160)).toContain('V156.0');
    expect(column(10, 12, 100, 99.8)).toBe('');
  });

  it('lays bars out in bands, a pair around the centre with a gap of two pixels', () => {
    const layout = barsLayout(
      426,
      220,
      ['a', 'b'],
      [
        [100, 50],
        [0, 25],
      ],
      1,
    );
    expect(layout.ticks.map((t) => t.value)).toEqual([0, 25, 50, 75, 100]);
    expect(layout.ticks.find((t) => t.zero)?.y).toBe(196);
    expect(layout.band).toEqual({ x: 58 + 184, width: 184 });
    expect(layout.bars[1]?.income).toBe('');
    expect(layout.at(60)).toBe(0);
    expect(layout.at(300)).toBe(1);
    expect(layout.at(5)).toBe(0);
  });

  it('Bars of expenses alone: one bar per step in the middle of its band, the axis from that side only', () => {
    const both = barsLayout(
      426,
      220,
      ['a', 'b'],
      [
        [1000, 50],
        [0, 25],
      ],
      null,
    );
    const alone = barsLayout(
      426,
      220,
      ['a', 'b'],
      [
        [1000, 50],
        [0, 25],
      ],
      null,
      'Expenses',
    );
    expect(alone.ticks.at(-1)?.value).toBeLessThan(both.ticks.at(-1)?.value ?? 0);
    expect(alone.bars.every((b) => b.income === '')).toBe(true);
    expect(alone.bars.every((b) => b.expenses !== '')).toBe(true);
    const income = barsLayout(
      426,
      220,
      ['a', 'b'],
      [
        [1000, 50],
        [0, 25],
      ],
      null,
      'Income',
    );
    expect(income.bars[0]?.income).not.toBe('');
    expect(income.bars.every((b) => b.expenses === '')).toBe(true);
    const plain = barsLayout(426, 220, ['a'], [[10, 20]], null);
    const stated = barsLayout(426, 220, ['a'], [[10, 20]], null, 'Both');
    expect(stated.bars).toEqual(plain.bars);
    expect(stated.ticks).toEqual(plain.ticks);
  });

  it('puts a line point at its step and the opening value at the start edge', () => {
    const layout = lineLayout(300, 240, ['a', 'b', 'c'], 440_000, [452_000, 460_000, 476_000], 1);
    expect(layout.xs[0]).toBeCloseTo(layout.left + (300 - layout.left - 8) / 3, 5);
    expect(layout.line.startsWith(`M${layout.left.toFixed(1)} `)).toBe(true);
    expect(layout.cross).toBe(layout.xs[1]);
    expect(layout.dots.map((d) => d.index)).toEqual([1, 2]);
    expect(layout.ticks[0]?.zero).toBe(true);
    expect(layout.at(layout.xs[2] ?? 0)).toBe(2);
    expect(layout.at(0)).toBe(0);
  });

  it('draws a single point without an opening value', () => {
    const layout = lineLayout(300, 240, ['a'], null, [10], null);
    expect(layout.line).toMatch(/^M[\d.]+ [\d.]+$/);
    expect(layout.dots).toHaveLength(1);
  });
});

describe('bars of the result', () => {
  const layout = (values: [number, number][]) =>
    barsLayout(
      426,
      220,
      values.map(() => 'a'),
      values,
      null,
      'Result',
    );

  it('go up from zero for a gain and down for a loss, one per step', () => {
    const l = layout([
      [1000, 180],
      [15000, 22000],
      [500, 500],
    ]);
    const zero = l.y(0).toFixed(1);
    const end = (i: number) => Number(/V([\d.]+)Q/.exec(l.bars[i]!.result)?.[1]);
    expect(l.bars[0]?.result).toContain(` ${zero}V`);
    expect(end(0)).toBeLessThan(l.y(0));
    expect(end(1)).toBeGreaterThan(l.y(0));
    expect(l.bars[2]?.result).toBe('');
    expect(l.bars.every((b) => b.income === '' && b.expenses === '')).toBe(true);
    expect(l.ticks[0]?.value).toBeLessThanOrEqual(-7000);
  });

  it('hang from the top line when every step is below zero', () => {
    const l = layout([
      [0, 300],
      [0, 900],
    ]);
    expect(l.ticks.at(-1)?.value).toBe(0);
    for (const bar of l.bars) {
      expect(bar.result).toContain(` ${l.y(0).toFixed(1)}V`);
      expect(Number(/V([\d.]+)Q/.exec(bar.result)?.[1])).toBeGreaterThan(l.y(0));
    }
  });
});

describe('axis labels', () => {
  const labels = (lo: number, hi: number) => {
    const ticks = niceTicks(lo, hi);
    const step = (ticks[1] ?? 1) - (ticks[0] ?? 0);
    return ticks.map((t) => axisLabel(t, step));
  };

  it('keeps the fraction digits the step needs, so a range far from zero reads differently at every tick', () => {
    const range = labels(1_245_000, 1_272_000);
    expect(new Set(range).size).toBe(range.length);
    expect(range[0]).toBe('1,24 млн');
    expect(labels(41_250, 41_250 + 1000).every((l) => l.endsWith(' тис.'))).toBe(true);
    const small = labels(0, 0.004);
    expect(new Set(small).size).toBe(small.length);
    expect(small.at(-1)).toBe('0,004');
  });

  it('reads round values plainly and negative ones with a true minus', () => {
    expect(labels(0, 100_000)).toEqual(['0', '25 тис.', '50 тис.', '75 тис.', '100 тис.']);
    expect(labels(-50_000, 50_000)[0]).toBe('−50 тис.');
    expect(axisLabel(1_500_000, 500_000)).toBe('1,5 млн');
  });

  it('gives a start margin that holds the widest label', () => {
    const wide = barsLayout(640, 220, ['a'], [[1_245_000, 1_272_000]], null);
    const narrow = barsLayout(640, 220, ['a'], [[10, 20]], null);
    const longest = Math.max(...wide.ticks.map((t) => t.text.length));
    expect(wide.left).toBeGreaterThanOrEqual(longest * 7 + 14);
    expect(narrow.left).toBe(58);
    expect(new Set(wide.ticks.map((t) => t.text)).size).toBe(wide.ticks.length);
  });
});
