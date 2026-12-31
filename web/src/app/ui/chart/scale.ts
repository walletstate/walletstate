/** The geometry of the charts: round ticks, positions and the paths of the marks. The same shapes as `tools/design/charts.py`. */

/** A position on screen from a decimal string; the only place a chart turns an amount into a number. */
export const position = (decimal: string): number => Number(decimal);

export const AxisWidth = 58;
const Top = 10;
const LabelRoom = 24;
const LabelBase = 6;
const Gap = 2;
const MaxBar = 24;
const MinBar = 3;
const Round = 4;
const LineMargin = 8;

/** Round axis values that cover `lo`..`hi`: a step of 1, 2, 2.5 or 5 times a power of ten. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  const span = hi - lo || 1;
  const raw = span / count;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => unit * m).find((s) => s >= raw) ?? unit * 10;
  const first = Math.floor(lo / step);
  const last = Math.ceil(hi / step);
  return Array.from({ length: last - first + 1 }, (_, i) => +((first + i) * step).toPrecision(12));
}

const ruler = new Intl.NumberFormat('uk-UA', { useGrouping: false, maximumFractionDigits: 10 });

/**
 * An axis value as a short text: «25 тис.», «1,5 млн». Its unit comes from its size, its fraction digits from the
 * `step` between ticks, so neighbours always read differently. It is a label of the axis, not an amount of the ledger.
 */
export function axisLabel(value: number, step = 1): string {
  const abs = Math.abs(value);
  const [unit, name] =
    abs >= 1_000_000 ? [1_000_000, ' млн'] : abs >= 1000 ? [1000, ' тис.'] : [1, ''];
  const scaled = value / unit;
  const digits = Math.max(0, -Math.floor(Math.log10(step / unit)) + 1);
  const rounded = Number.isInteger(+scaled.toFixed(10))
    ? scaled
    : +scaled.toFixed(Math.min(digits, 10));
  return `${ruler.format(rounded)}${name}`.replace('-', '−');
}

/** The labels of the steps that fit: every n-th one, counted back from the marked point or the last one. */
export function thinLabels(
  labels: readonly string[],
  centers: readonly number[],
  marked: number | null,
): string[] {
  const widest = Math.max(0, ...labels.map((l) => l.length));
  const room = Math.max(27, widest * 7 + 8);
  const gap = centers.length > 1 ? (centers[1] ?? 0) - (centers[0] ?? 0) : room;
  const every = Math.max(1, Math.ceil(room / gap));
  const keep = (marked ?? labels.length - 1) % every;
  return labels.map((label, i) => (i % every === keep ? label : ''));
}

const written = new Intl.NumberFormat('uk-UA', {
  useGrouping: 'always',
  maximumFractionDigits: 10,
});

/** A tick of a price: written out below a million, since «1,05 тис.» does not read as a price. */
export function priceAxisLabel(value: number, step = 1): string {
  const abs = Math.abs(value);
  return abs >= 1000 && abs < 1_000_000
    ? written.format(value).replace('-', '−')
    : axisLabel(value, step);
}

/**
 * The labels that fit when only some steps have one: every n-th of them, counted back from the last one. They do not
 * move when a point is marked.
 */
export function thinFixed(labels: readonly string[], centers: readonly number[]): string[] {
  const named = labels.flatMap((l, i) => (l ? [i] : []));
  const widest = Math.max(0, ...labels.map((l) => l.length));
  const room = Math.max(27, widest * 7 + 8);
  const first = named[0] ?? 0;
  const last = named[named.length - 1] ?? 0;
  const gap =
    named.length > 1 ? ((centers[last] ?? 0) - (centers[first] ?? 0)) / (named.length - 1) : room;
  const every = Math.max(1, Math.ceil(room / gap));
  const kept = new Set(named.filter((_, n) => (named.length - 1 - n) % every === 0));
  return labels.map((label, i) => (kept.has(i) ? label : ''));
}

export interface Tick {
  readonly value: number;
  readonly y: number;
  readonly text: string;
  /** The line the bars start from, or the lower edge of an axis that does not start at zero. */
  readonly zero: boolean;
}

export interface Label {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly anchor: 'middle' | 'end';
  readonly marked: boolean;
}

interface Frame {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly bottom: number;
  readonly ticks: readonly Tick[];
  readonly labels: readonly Label[];
  readonly y: (value: number) => number;
}

interface Axis {
  readonly left: number;
  readonly texts: readonly string[];
}

/** The texts of the ticks and the start margin that holds the widest of them. */
function axisOf(ticks: readonly number[], label = axisLabel): Axis {
  const step = ticks.length > 1 ? (ticks[1] ?? 0) - (ticks[0] ?? 0) : 1;
  const texts = ticks.map((v) => label(v, step));
  return { texts, left: Math.max(AxisWidth, Math.max(...texts.map((t) => t.length)) * 7 + 14) };
}

function frame(
  width: number,
  height: number,
  values: readonly number[],
  texts: readonly string[],
  centers: readonly number[],
  marked: number | null,
  axis: Axis,
  fixed = false,
): Frame {
  const { left, texts: tickTexts } = axis;
  const bottom = height - LabelRoom;
  const first = values[0] ?? 0;
  const last = values[values.length - 1] ?? 1;
  const y = (v: number): number => bottom - ((v - first) / (last - first || 1)) * (bottom - Top);
  const ticks = values.map((value) => ({
    value,
    y: y(value),
    text: tickTexts[values.indexOf(value)] ?? '',
    zero: value === 0 || (value === first && first > 0),
  }));
  const shown = fixed ? thinFixed(texts, centers) : thinLabels(texts, centers, marked);
  const labels = shown.flatMap((text, index) => {
    if (!text) return [];
    const x = centers[index] ?? 0;
    const edge = x > width - 14;
    return [
      {
        index,
        x: edge ? width : x,
        y: height - LabelBase,
        text,
        anchor: edge ? ('end' as const) : ('middle' as const),
        marked: index === marked,
      },
    ];
  });
  return { width, height, left, bottom, ticks, labels, y };
}

export interface BarsLayout extends Frame {
  /** The highlight behind the marked step, and the width of every step's band. */
  readonly band: { readonly x: number; readonly width: number } | null;
  readonly bars: readonly {
    readonly index: number;
    readonly income: string;
    readonly expenses: string;
    readonly result: string;
  }[];
  /** The step under a horizontal position. */
  readonly at: (x: number) => number;
}

/** A bar from the zero line `y0` to `y1`: square at the zero line, rounded at the data end. Empty for no height. */
export function column(x: number, w: number, y0: number, y1: number): string {
  const h = y0 - y1;
  if (Math.abs(h) < 0.5) return '';
  const r = Math.min(Round, w / 2, Math.abs(h));
  const s = h > 0 ? 1 : -1;
  const n = (v: number) => v.toFixed(1);
  return (
    `M${n(x)} ${n(y0)}V${n(y1 + s * r)}Q${n(x)} ${n(y1)} ${n(x + r)} ${n(y1)}` +
    `H${n(x + w - r)}Q${n(x + w)} ${n(y1)} ${n(x + w)} ${n(y1 + s * r)}V${n(y0)}Z`
  );
}

/** What the bars draw of each step: both sides as a pair, one of them alone, or the result, income minus expenses. */
export type BarSides = 'Both' | 'Expenses' | 'Income' | 'Result';

/**
 * Bars: `values` are the income and the expenses of each step as numbers; the axis always holds zero. A pair has the
 * income bar first; one side or the result has one bar per step in the middle of the step's band, and its axis knows only
 * that. A negative bar goes down from zero.
 */
export function barsLayout(
  width: number,
  height: number,
  texts: readonly string[],
  values: readonly (readonly [number, number])[],
  marked: number | null,
  sides: BarSides = 'Both',
): BarsLayout {
  const alone = ([income, expenses]: readonly [number, number]): number =>
    sides === 'Income' ? income : sides === 'Expenses' ? expenses : income - expenses;
  const flat = [...values.flatMap((v) => (sides === 'Both' ? v : [alone(v)])), 0];
  const ticks = niceTicks(Math.min(...flat), Math.max(...flat));
  const axis = axisOf(ticks);
  const left = axis.left;
  const band = (width - left) / Math.max(1, values.length);
  const centers = values.map((_, i) => left + band * (i + 0.5));
  const f = frame(width, height, ticks, texts, centers, marked, axis);
  const count = sides === 'Both' ? 2 : 1;
  const gaps = Gap * (count - 1);
  const w = Math.min(MaxBar, Math.max(MinBar, (band * 0.64 - gaps) / count));
  const zero = f.y(0);
  return {
    ...f,
    band: marked === null ? null : { x: left + band * marked, width: band },
    bars: values.map((value, index) => {
      const x = (centers[index] ?? 0) - (w * count + gaps) / 2;
      const none = { index, income: '', expenses: '', result: '' };
      if (sides === 'Both')
        return {
          ...none,
          income: column(x, w, zero, f.y(value[0])),
          expenses: column(x + w + Gap, w, zero, f.y(value[1])),
        };
      const bar = column(x, w, zero, f.y(alone(value)));
      if (sides === 'Income') return { ...none, income: bar };
      return sides === 'Expenses' ? { ...none, expenses: bar } : { ...none, result: bar };
    }),
    at: (x) => Math.min(values.length - 1, Math.max(0, Math.floor((x - left) / band))),
  };
}

/** A mark of its own on the line: what kind of price a point is. */
export type MarkKind = 'manual' | 'exchange';

export interface Dot {
  readonly index: number;
  readonly x: number;
  readonly y: number;
}

export interface Mark extends Dot {
  readonly kind: MarkKind;
  readonly marked: boolean;
  /** The radius of an exchange's circle, or the path of a manual price's diamond. */
  readonly r: number;
  readonly path: string;
}

export interface LineLayout extends Frame {
  readonly xs: readonly number[];
  readonly area: string;
  readonly line: string;
  /** The dashed level line over the steps without a value; empty when there are none. */
  readonly gap: string;
  /** The vertical line through the marked point. */
  readonly cross: number | null;
  readonly dots: readonly Dot[];
  /** Values with no neighbour, drawn as small dots. */
  readonly alone: readonly Dot[];
  readonly marks: readonly Mark[];
  /** The step with a value nearest to a horizontal position. */
  readonly at: (x: number) => number;
}

export interface LineOptions {
  /** A mark per step, for the steps that have one. */
  readonly marks?: readonly (MarkKind | null)[];
  /** The labels are given for chosen steps only and stay where they are. */
  readonly fixedLabels?: boolean;
  readonly tickText?: (value: number, step?: number) => string;
}

/**
 * A line through the value at the end of each step, standing at its label; the opening value, when there is one, is
 * drawn at the start edge. A step without a value (null) is a dashed level line at the last known one. The axis need
 * not start at zero.
 */
export function lineLayout(
  width: number,
  height: number,
  texts: readonly string[],
  opening: number | null,
  values: readonly (number | null)[],
  marked: number | null,
  options: LineOptions = {},
): LineLayout {
  const known = values.flatMap((v, index) => (v === null ? [] : [{ index, value: v }]));
  const every = [...known.map((k) => k.value), ...(opening === null ? [] : [opening])];
  const ticks = niceTicks(Math.min(...every), Math.max(...every));
  const axis = axisOf(ticks, options.tickText);
  const left = axis.left;
  const band = (width - left - LineMargin) / Math.max(1, values.length);
  const xs = values.map((_, i) => left + band * (i + 1));
  const f = frame(width, height, ticks, texts, xs, marked, axis, options.fixedLabels);
  const first = ticks[0] ?? 0;
  const top = ticks[ticks.length - 1] ?? 0;
  const base = f.y(top > 0 ? Math.max(0, first) : top);
  const n = (v: number) => v.toFixed(1);
  const x = (i: number) => (i < 0 ? left : (xs[i] ?? 0));
  const to = (i: number, v: number) => `${n(x(i))} ${n(f.y(v))}`;

  let line = '';
  let gap = '';
  const outline: string[] = [];
  const edges: number[] = [];
  const corner = (i: number, v: number) => {
    outline.push(to(i, v));
    edges.push(x(i));
  };
  let before = opening === null ? null : { index: -1, value: opening };
  if (before) corner(-1, before.value);
  for (const point of known) {
    if (!before || point.index - before.index > 1) {
      if (before) {
        gap += `M${to(before.index, before.value)}H${n(x(point.index))}V${n(f.y(point.value))}`;
        corner(point.index, before.value);
      }
      line += `M${to(point.index, point.value)}`;
    } else {
      if (!line || before.index < 0) line += `M${to(before.index, before.value)}`;
      line += `L${to(point.index, point.value)}`;
    }
    corner(point.index, point.value);
    before = point;
  }
  if (before && before.index < values.length - 1) {
    gap += `M${to(before.index, before.value)}H${n(x(values.length - 1))}`;
    corner(values.length - 1, before.value);
  }
  const area = `M${outline.join('L')}L${n(edges[edges.length - 1] ?? left)} ${n(base)}L${n(edges[0] ?? left)} ${n(base)}Z`;

  const marks = known.flatMap(({ index, value }): Mark[] => {
    const kind = options.marks?.[index];
    if (!kind) return [];
    const cx = x(index);
    const cy = f.y(value);
    const big = index === marked;
    const r = kind === 'manual' ? (big ? 7 : 5.5) : big ? 6 : 4.5;
    const path =
      kind === 'manual' ? `M${n(cx)} ${n(cy - r)}l${r} ${r}l-${r} ${r}l-${r} -${r}Z` : '';
    return [{ index, x: cx, y: cy, kind, marked: big, r, path }];
  });
  const plain = known.filter(({ index }) => !options.marks?.[index]);
  const last = known[known.length - 1]?.index;
  const dot = ({ index, value }: { index: number; value: number }): Dot => ({
    index,
    x: x(index),
    y: f.y(value),
  });
  const big = (index: number) => index === last || index === marked;
  return {
    ...f,
    xs,
    line,
    gap,
    area,
    cross: marked === null ? null : (xs[marked] ?? null),
    dots: plain.filter((p) => big(p.index)).map(dot),
    alone: plain
      .filter(
        (p) =>
          !big(p.index) &&
          (values[p.index - 1] ?? null) === null &&
          (values[p.index + 1] ?? null) === null,
      )
      .map(dot),
    marks,
    at: (px) =>
      known.reduce(
        (best, k) => (Math.abs(x(k.index) - px) < Math.abs(x(best) - px) ? k.index : best),
        known[0]?.index ?? 0,
      ),
  };
}
