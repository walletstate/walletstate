import { MaxHeight, Widths } from './cards/card-model';
import { clamp, nearestWidth } from './dashboard-draft';

/** The measures of the grid a card is resized in. */
export interface GridGeometry {
  /** 12 on a wide page, 2 on a tablet. */
  readonly columns: number;
  readonly columnWidth: number;
  readonly rowHeight: number;
  readonly gap: number;
}

export interface CardSize {
  readonly width: number;
  readonly height: number;
}

/** The geometry of a grid element as the browser laid it out; undefined where it cannot be measured. */
export function measure(grid: HTMLElement): GridGeometry | undefined {
  const style = getComputedStyle(grid);
  const tracks = style.gridTemplateColumns.split(' ').filter((t) => t.endsWith('px'));
  const rows = style.gridAutoRows.split(' ')[0] ?? '';
  const gap = Number.parseFloat(style.columnGap);
  const columnWidth = Number.parseFloat(tracks[0] ?? '');
  const rowHeight = Number.parseFloat(rows);
  if (![gap, columnWidth, rowHeight].every(Number.isFinite) || tracks.length < 2) return undefined;
  return { columns: tracks.length, columnWidth, rowHeight, gap };
}

/**
 * The size a card has when its corner is dragged by `dx` and `dy` pixels: the width snaps to the allowed ones (on a
 * tablet to a half or the whole row), the height to whole rows.
 */
export function sizeAfterDrag(
  card: CardSize & { readonly pxWidth: number; readonly pxHeight: number },
  dx: number,
  dy: number,
  geometry: GridGeometry,
): CardSize {
  const { columnWidth, rowHeight, gap } = geometry;
  const columns = Math.round((card.pxWidth + dx + gap) / (columnWidth + gap));
  const rows = Math.round((card.pxHeight + dy + gap) / (rowHeight + gap));
  const half = Widths.filter((w) => w <= 4);
  const width =
    geometry.columns >= 12
      ? nearestWidth(columns)
      : columns <= 1
        ? card.width <= 4
          ? card.width
          : (half[half.length - 1] ?? 4)
        : card.width > 4
          ? card.width
          : 12;
  return { width, height: clamp(rows, 1, MaxHeight) };
}
