import { type FlowSlice, LeastNode, RowHeight, flowAbove, flowBeside } from './flow-layout';

const slice = (id: string, amount: string, group: string | null = 'g'): FlowSlice => ({
  id,
  group,
  amount,
});

const total = (shapes: readonly { height: number }[]) => shapes.reduce((n, s) => n + s.height, 0);

const from = [slice('a', '300'), slice('b', '100')];
const to = [slice('c', '200'), slice('d', '150'), slice('e', '50')];

describe('the drawing of a money flow', () => {
  it('makes heights proportional on one scale for both sides, with the sides of the middle equal', () => {
    for (const drawing of [flowBeside([from, to], 400), flowAbove([from, to])]) {
      const [left, right] = drawing.sides;
      const scale = left[0]!.height / 300;
      for (const [shapes, amounts] of [
        [left, [300, 100]],
        [right, [200, 150, 50]],
      ] as const)
        shapes.forEach((s, i) => expect(s.height / amounts[i]!).toBeCloseTo(scale, 6));
      expect(total(left)).toBeCloseTo(total(right), 6);
      expect(total(left)).toBeCloseTo(drawing.middle.height, 6);
    }
  });

  it('gives a slot at least the height of a row, so that names never overlap', () => {
    const drawing = flowBeside(
      [[slice('a', '1000')], Array.from({ length: 12 }, (_, i) => slice(`r${i}`, i ? '1' : '989'))],
      100,
    );
    const tops = [...drawing.rows]
      .filter(([id]) => id.startsWith('r'))
      .map(([, y]) => y)
      .sort((a, b) => a - b);
    tops.slice(1).forEach((y, i) => expect(y - tops[i]!).toBeGreaterThanOrEqual(RowHeight));
    expect(drawing.height).toBeGreaterThan(100);
  });

  it('draws a band too thin to see with the least width', () => {
    const drawing = flowAbove([[slice('a', '100000')], [slice('b', '99999'), slice('c', '1')]]);
    expect(drawing.sides[1][1]!.height).toBe(LeastNode);
    expect(flowBeside([[slice('a', '100000')], [slice('c', '100000')]], 300).height).toBe(300);
  });

  it('keeps many tiny rows inside the drawing above the lists', () => {
    const tiny = Array.from({ length: 30 }, (_, i) => slice(`t${i}`, '1'));
    const drawing = flowAbove([[slice('a', '100030')], [slice('b', '100000'), ...tiny]]);
    const last = drawing.sides[1].at(-1)!;
    expect(last.y + last.height).toBeLessThanOrEqual(drawing.height + 0.001);
    expect(drawing.sides[1][0]!.y).toBeGreaterThanOrEqual(0);
  });

  it('centres the shorter side and leaves the middle to one bar', () => {
    const drawing = flowBeside([[slice('a', '100')], to.map((s) => ({ ...s, amount: '33' }))], 300);
    const [only] = drawing.sides[0];
    expect(only!.y + only!.height / 2).toBeCloseTo((300 + 46) / 2, 0);
    expect(drawing.middle.top).toBeGreaterThan(0);
  });

  it('puts the difference after the rows without a heading of its own', () => {
    const drawing = flowBeside([[slice('a', '50', 'income'), slice('d', '50', null)], from], 300);
    expect([...drawing.headings[0].keys()]).toEqual(['income']);
  });
});
