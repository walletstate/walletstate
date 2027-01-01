import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { type Params, Router, RouterLink } from '@angular/router';

import type { UnpricedItem } from '../../../../core/analytics/unpriced';
import { signOf, negateAmount } from '../../../../core/entries/decimal';
import type { AmountAsset } from '../../../../core/format/amount';
import { Amount } from '../../../../ui/amount/amount';
import { ChartUnpriced } from '../../../../ui/chart/chart-unpriced';
import { FlowDiagram, type FlowLook } from '../../../../ui/chart/flow-diagram';
import { type FlowSlice, flowAbove, flowBeside } from '../../../../ui/chart/flow-layout';
import { Icon } from '../../../../ui/icon/icon';
import type { DifferenceName, FlowFigures, FlowKind, FlowRow, FlowSideName } from './figures';

/** The height of the drawing where the card has none of its own to share out. */
const DefaultHeight = 300;

const colours: Record<FlowKind, string> = {
  income: 'income',
  back: 'expenses',
  sold: 'invested',
  taken: 'deposits',
  expenses: 'expenses',
  invested: 'invested',
  deposits: 'deposits',
  returned: 'income',
};

const kindNames: Record<FlowKind, string> = {
  income: $localize`:@@dash.flow.kind.income:Income`,
  back: $localize`:@@dash.flow.kind.back:Refunds of expenses`,
  sold: $localize`:@@dash.flow.kind.sold:From selling assets`,
  taken: $localize`:@@dash.flow.kind.taken:Taken from deposits`,
  expenses: $localize`:@@dash.flow.kind.expenses:Spent`,
  invested: $localize`:@@dash.flow.invested:Invested`,
  deposits: $localize`:@@dash.flow.deposits:Put on deposits`,
  returned: $localize`:@@dash.flow.kind.returned:Income returned`,
};

const differenceNames: Record<DifferenceName, string> = {
  left: $localize`:@@dash.flow.left:Left over`,
  earlier: $localize`:@@dash.flow.earlier:From earlier balances`,
  difference: $localize`:@@dash.flow.difference:Difference`,
};

const unpricedLabels: Record<FlowSideName, string> = {
  income: $localize`:@@dash.flow.unpriced.income:Not counted, income:`,
  expenses: $localize`:@@dash.flow.unpriced.expenses:Not counted, expenses:`,
  invested: $localize`:@@dash.flow.unpriced.invested:Not counted, investments:`,
  deposits: $localize`:@@dash.flow.unpriced.deposits:Not counted, deposits:`,
};

function nameOf(row: FlowRow, difference: DifferenceName): string {
  switch (row.type) {
    case 'rest':
      return $localize`:@@dash.flow.rest:Rest: ${row.count}:count:`;
    case 'several':
      return $localize`:@@dash.flow.several:Several assets`;
    case 'difference':
      return differenceNames[difference];
    case 'item':
      return row.name ?? '';
  }
}

/** The height left for the drawing in a card of a fixed height: what is above and below it taken off. */
function roomFor(host: HTMLElement, flow: HTMLElement, body: HTMLElement): number {
  const style = getComputedStyle(body);
  if (style.overflowY !== 'auto') return DefaultHeight;
  const box = flow.getBoundingClientRect();
  const above = box.top - body.getBoundingClientRect().top + body.scrollTop;
  const below = host.getBoundingClientRect().bottom - box.bottom;
  const room = body.clientHeight - above - below - (parseFloat(style.paddingBottom) || 0);
  return Math.max(0, Math.floor(room));
}

/** «Рух коштів»: the sums, the drawing and the two lists, which say everything the drawing does. */
@Component({
  selector: 'ws-dash-money-flow',
  imports: [Amount, ChartUnpriced, FlowDiagram, Icon, RouterLink],
  templateUrl: './money-flow-view.html',
  host: { style: 'display: block' },
})
export class DashMoneyFlow {
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly figures = input.required<FlowFigures>();
  readonly rowLinks = input.required<ReadonlyMap<string, Params>>();
  readonly asset = input.required<AmountAsset>();
  readonly unpriced = input<readonly { side: FlowSideName; item: UnpricedItem }[]>([]);
  /** A preview has no links. */
  readonly links = input(true);

  private readonly flow = viewChild<ElementRef<HTMLElement>>('flow');
  /** Nothing until the card is measured: the rows alone then decide, so the card is not taller than it will be. */
  private readonly height = signal(0);

  private readonly pointed = signal<string | null>(null);
  private readonly focused = signal<string | null>(null);
  private readonly tapped = signal<string | null>(null);

  private readonly rows = computed(
    () => new Map([...this.figures().from, ...this.figures().to].map((r) => [r.id, r] as const)),
  );
  protected readonly marked = computed(
    () =>
      [this.pointed(), this.focused(), this.tapped()].find(
        (id) => id !== null && this.rows().has(id),
      ) ?? null,
  );
  protected readonly markedShare = computed(() => {
    const id = this.marked();
    return id === null ? null : (this.rows().get(id)?.share ?? null);
  });

  protected readonly empty = computed(
    () => this.figures().from.length === 0 && this.figures().to.length === 0,
  );

  private readonly slices = computed(() => {
    const slice = (r: FlowRow): FlowSlice => ({ id: r.id, group: r.kind, amount: r.amount });
    return [this.figures().from.map(slice), this.figures().to.map(slice)] as const;
  });
  protected readonly beside = computed(() => flowBeside(this.slices(), this.height()));
  protected readonly above = computed(() => flowAbove(this.slices()));
  protected readonly look = computed(
    () =>
      new Map<string, FlowLook>(
        [...this.rows().values()].map((r) => [
          r.id,
          { colour: r.kind ? colours[r.kind] : 'rest', opens: this.linkOf(r) !== null },
        ]),
      ),
  );

  protected readonly lists = computed(() => {
    const figures = this.figures();
    const beside = this.beside();
    return (
      [
        [figures.from, 'is-in', $localize`:@@dash.flow.from:From`],
        [figures.to, 'is-out', $localize`:@@dash.flow.to:To`],
      ] as const
    ).map(([rows, css, heading], side) => {
      const groups: {
        kind: FlowKind | null;
        name: string;
        colour: string;
        y: number;
        rows: (FlowRow & { label: string; y: number; link: Params | null })[];
      }[] = [];
      for (const row of rows) {
        let group = groups.at(-1);
        if (!group || group.kind !== row.kind) {
          group = {
            kind: row.kind,
            name: row.kind ? kindNames[row.kind] : '',
            colour: row.kind ? colours[row.kind] : 'rest',
            y: row.kind ? (beside.headings[side]?.get(row.kind) ?? 0) : 0,
            rows: [],
          };
          groups.push(group);
        }
        group.rows.push({
          ...row,
          label: nameOf(row, figures.differenceName),
          y: beside.rows.get(row.id) ?? 0,
          link: this.linkOf(row),
        });
      }
      return { css, heading, groups };
    });
  });

  protected readonly sums = computed(() => {
    const f = this.figures();
    const difference =
      f.differenceName === 'earlier' && signOf(f.difference) < 0
        ? negateAmount(f.difference)
        : f.difference;
    return [
      { key: 'income', name: kindNames.income, amount: f.income, shown: true },
      {
        key: 'expenses',
        name: $localize`:@@dash.flow.expenses:Expenses`,
        amount: f.expenses,
        shown: true,
      },
      {
        key: 'invested',
        name: kindNames.invested,
        amount: f.invested,
        shown: signOf(f.invested) !== 0,
      },
      {
        key: 'deposits',
        name: kindNames.deposits,
        amount: f.deposits,
        shown: signOf(f.deposits) !== 0,
      },
      { key: 'rest', name: differenceNames[f.differenceName], amount: difference, shown: true },
    ].filter((s) => s.shown);
  });

  protected readonly unpricedNotes = computed(() =>
    (['income', 'expenses', 'invested', 'deposits'] as const).flatMap((side) => {
      const items = this.unpriced()
        .filter((u) => u.side === side)
        .map((u) => u.item);
      return items.length ? [{ side, label: unpricedLabels[side], items }] : [];
    }),
  );
  protected readonly differenceNote = computed(() =>
    signOf(this.figures().difference) === 0 ? null : this.figures().differenceName,
  );

  constructor() {
    effect((onCleanup) => {
      const flow = this.flow()?.nativeElement;
      const body = this.host.nativeElement.closest<HTMLElement>('.dash-card-body');
      if (!flow || !body || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() =>
        this.height.set(roomFor(this.host.nativeElement, flow, body)),
      );
      observer.observe(body);
      observer.observe(this.host.nativeElement);
      onCleanup(() => observer.disconnect());
    });
  }

  private linkOf(row: FlowRow): Params | null {
    return this.links() ? (this.rowLinks().get(row.id) ?? null) : null;
  }

  protected point(id: string | null): void {
    this.pointed.set(id);
  }

  protected focus(id: string | null): void {
    this.focused.set(id);
  }

  /** A mouse marks by pointing; a finger leaves the row, so its tap stays. */
  protected tap(id: string, event: Event): void {
    if ((event as PointerEvent).pointerType !== 'mouse')
      this.tapped.update((t) => (t === id ? null : id));
  }

  /** A band or a node: it opens what its row does, and one that opens nothing is marked. */
  protected choose(id: string): void {
    const row = this.rows().get(id);
    const link = row ? this.linkOf(row) : null;
    if (link) void this.router.navigate(['/entries'], { queryParams: link });
    else this.tapped.update((t) => (t === id ? null : id));
  }
}
