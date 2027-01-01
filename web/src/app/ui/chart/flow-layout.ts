/** The geometry of the money flow diagram. Amounts become numbers here only, to place marks. */
export interface FlowSlice {
  readonly id: string;
  /** The heading the row stands under; null for the difference, which has none. */
  readonly group: string | null;
  /** Positive. */
  readonly amount: string;
}

export interface FlowShape {
  readonly id: string;
  readonly y: number;
  readonly height: number;
  readonly path: string;
}

export interface FlowDrawing {
  readonly height: number;
  readonly middle: { readonly top: number; readonly height: number };
  /** The nodes and bands of «from» and of «to». */
  readonly sides: readonly [readonly FlowShape[], readonly FlowShape[]];
}

/** The drawing beside the lists, with the tops of their headings and rows. */
export interface FlowBeside extends FlowDrawing {
  readonly headings: readonly [ReadonlyMap<string, number>, ReadonlyMap<string, number>];
  readonly rows: ReadonlyMap<string, number>;
}

export const HeadingHeight = 24;
export const RowHeight = 26;
/** The heading of a list («Звідки», «Куди»). */
export const SideHeight = 22;
export const LeastNode = 1.5;
const RowGap = 4;
const DifferenceGap = 4;
const LeastBar = 60;
const AboveHeight = 200;
const AboveGap = 5;

type Sides = readonly [readonly FlowSlice[], readonly FlowSlice[]];

const value = (s: FlowSlice): number => Number(s.amount);

const totalOf = (side: readonly FlowSlice[]): number => side.reduce((n, s) => n + value(s), 0);

interface Placed {
  readonly headings: Map<string, number>;
  readonly slots: readonly { readonly row: number; readonly y: number; readonly height: number }[];
  readonly end: number;
}

/** Each row takes the larger of its node and its line of text, so names never overlap. */
function placeSide(side: readonly FlowSlice[], scale: number): Placed {
  let y = SideHeight;
  let group: string | null | undefined;
  const headings = new Map<string, number>();
  const slots = side.map((s) => {
    if (s.group !== group) {
      if (s.group === null) y += DifferenceGap;
      else {
        headings.set(s.group, y);
        y += HeadingHeight;
      }
      group = s.group;
    }
    const height = Math.max(value(s) * scale, LeastNode);
    const slot = Math.max(height + RowGap, RowHeight);
    const placed = { row: y + (slot - RowHeight) / 2, y: y + (slot - height) / 2, height };
    y += slot;
    return placed;
  });
  return { headings, slots, end: y };
}

const round = (n: number): string => n.toFixed(1);

function band(
  side: 0 | 1,
  node: { y: number; height: number },
  middle: { y: number; height: number },
) {
  const [a, b] = side === 0 ? [node, middle] : [middle, node];
  const [x0, x1] = side === 0 ? [0, 49] : [51, 100];
  const mx = (x0 + x1) / 2;
  return (
    `M${x0} ${round(a.y)}C${mx} ${round(a.y)} ${mx} ${round(b.y)} ${x1} ${round(b.y)}` +
    `V${round(b.y + b.height)}C${mx} ${round(b.y + b.height)} ${mx} ${round(a.y + a.height)} ${x0} ${round(a.y + a.height)}Z`
  );
}

function shapes(
  side: 0 | 1,
  slices: readonly FlowSlice[],
  nodes: readonly { y: number; height: number }[],
  top: number,
  scale: number,
): readonly FlowShape[] {
  let at = top;
  return slices.map((s, i) => {
    const node = nodes[i] ?? { y: 0, height: 0 };
    const height = Math.max(value(s) * scale, LeastNode);
    const path = band(side, node, { y: at, height });
    at += height;
    return { id: s.id, y: node.y, height: node.height, path };
  });
}

/** Both sides on one scale, beside the lists: the drawing takes `height`, or more when the rows need it. */
export function flowBeside(sides: Sides, height: number): FlowBeside {
  const total = totalOf(sides[0]);
  const fits = (scale: number) => sides.every((s) => placeSide(s, scale).end <= height);
  let low = 0;
  let high = height / total;
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  const scale = Math.max(low, LeastBar / total);
  const full = Math.max(height, ...sides.map((s) => Math.ceil(placeSide(s, scale).end)));
  const top = (full - total * scale) / 2 + SideHeight / 2;
  const rows = new Map<string, number>();
  const [from, to] = sides.map((slices, side) => {
    const placed = placeSide(slices, scale);
    const down = (full - placed.end) / 2;
    slices.forEach((s, i) => rows.set(s.id, (placed.slots[i]?.row ?? 0) + down));
    return {
      headings: new Map([...placed.headings].map(([g, y]) => [g, y + down])),
      shapes: shapes(
        side as 0 | 1,
        slices,
        placed.slots.map((s) => ({ y: s.y + down, height: s.height })),
        top,
        scale,
      ),
    };
  }) as [
    { headings: Map<string, number>; shapes: readonly FlowShape[] },
    { headings: Map<string, number>; shapes: readonly FlowShape[] },
  ];
  return {
    height: full,
    middle: { top, height: total * scale },
    sides: [from.shapes, to.shapes],
    headings: [from.headings, to.headings],
    rows,
  };
}

/** The drawing above the lists: nodes a small gap apart, the shorter side centred. */
export function flowAbove(sides: Sides): FlowDrawing {
  const total = totalOf(sides[0]);
  const gaps = (slices: readonly FlowSlice[]) => AboveGap * (slices.length - 1);
  const most = Math.max(gaps(sides[0]), gaps(sides[1]));
  const scale = (Math.max(AboveHeight, most + LeastBar) - most) / total;
  const nodeOf = (s: FlowSlice) => Math.max(value(s) * scale, LeastNode);
  const taken = sides.map((side) => side.reduce((n, s) => n + nodeOf(s), 0) + gaps(side));
  const height = Math.max(AboveHeight, ...taken);
  const top = (height - total * scale) / 2;
  const [from, to] = sides.map((slices, side) => {
    let y = (height - (taken[side] ?? 0)) / 2;
    const nodes = slices.map((s) => {
      const node = { y, height: nodeOf(s) };
      y += node.height + AboveGap;
      return node;
    });
    return shapes(side as 0 | 1, slices, nodes, top, scale);
  }) as [readonly FlowShape[], readonly FlowShape[]];
  return { height, middle: { top, height: total * scale }, sides: [from, to] };
}
