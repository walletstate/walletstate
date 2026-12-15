import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { Tree, type TreeMove, type TreeNode } from './tree';

const nodes: readonly TreeNode[] = [
  {
    id: 'banks',
    label: 'Банки',
    children: [{ id: 'mono', label: 'Monobank', children: [{ id: 'cards', label: 'Картки' }] }],
  },
  { id: 'cash', label: 'Готівка' },
  { id: 'deposits', label: 'Депозити' },
];

@Component({
  selector: 'ws-tree-host',
  imports: [Tree],
  template: `
    <ws-tree
      label="Папки"
      [nodes]="nodes"
      draggable
      [canDrop]="canDrop()"
      (move)="moves.push($event)"
    />
  `,
})
class Host {
  readonly nodes = nodes;
  readonly canDrop = signal<(move: TreeMove) => boolean>(() => true);
  readonly moves: TreeMove[] = [];
}

const rowHeight = 30;
const row = (id: string) => document.querySelector<HTMLElement>(`.tree-item[data-id="${id}"]`)!;
let fixture: ComponentFixture<Host>;
const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  fixture.detectChanges();
};

function press(target: EventTarget, type: string, x: number, y: number): void {
  const event = new MouseEvent(type, {
    clientX: x,
    clientY: y,
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: 1,
    detail: 1,
  });
  // jsdom does not compute the page position that CDK reads
  Object.defineProperties(event, {
    pageX: { value: x },
    pageY: { value: y },
  });
  target.dispatchEvent(event);
}

const order = ['banks', 'mono', 'cards', 'cash', 'deposits'];

/** jsdom has no layout: rows are stacked 30px each in `order`, and the pointer is over the row at its `y`. */
function fakeLayout(): void {
  document.elementsFromPoint = (_x, y) => {
    const found = document.querySelector<HTMLElement>(
      `.tree-item[data-id="${order[Math.floor(y / rowHeight)]}"]`,
    );
    return found ? [found] : [];
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = Math.max(order.indexOf((this as HTMLElement).dataset?.['id'] ?? ''), 0) * rowHeight;
    return new DOMRect(0, top, 300, rowHeight);
  });
}

/** Drags `from` to the row at `rowIndex`, `share` of the way down that row; releases when `release` is true. */
async function dragTo(
  from: string,
  rowIndex: number,
  share: number,
  release = true,
): Promise<void> {
  const start = order.indexOf(from) * rowHeight + 5;
  press(row(from), 'mousedown', 10, start);
  press(document, 'mousemove', 10, start + 10);
  await flush();
  press(document, 'mousemove', 10, rowIndex * rowHeight + rowHeight * share);
  await flush();
  if (release) {
    press(document, 'mouseup', 10, rowIndex * rowHeight + rowHeight * share);
    await flush();
  }
}

describe('tree dragging', () => {
  let host: Host;

  beforeEach(async () => {
    fakeLayout();
    fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    host = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('marks into, before and after with the design classes, and emits the move on drop', async () => {
    // rows: banks, mono, cards, cash, deposits
    await dragTo('deposits', 3, 0.5, false);
    expect(row('cash').classList).toContain('drop-target');
    press(document, 'mouseup', 10, 3 * rowHeight + 15);
    await flush();
    expect(host.moves).toEqual([{ id: 'deposits', parent: 'cash', index: 0 }]);
  });

  it('draws the line before the first subfolder for the lower third of an open folder', async () => {
    await dragTo('deposits', 0, 0.9, false);
    expect(row('mono').classList).toContain('drop-before');
    expect(row('banks').classList).not.toContain('drop-after');
    press(document, 'mouseup', 10, 0.9 * rowHeight);
    await flush();
    expect(host.moves).toEqual([{ id: 'deposits', parent: 'banks', index: 0 }]);
  });

  it('marks the lower third of a folder without subfolders as «after»', async () => {
    await dragTo('cash', 4, 0.9, false);
    expect(row('deposits').classList).toContain('drop-after');
    press(document, 'mouseup', 10, 4 * rowHeight + 27);
    await flush();
    await dragTo('deposits', 3, 0.1, false);
    expect(row('cash').classList).toContain('drop-before');
  });

  it('dims rows that canDrop refuses, and the dragged folder with its subfolders', async () => {
    host.canDrop.set((move) => move.parent !== null && move.parent !== 'cash');
    await dragTo('banks', 3, 0.5, false);
    expect(row('cash').classList).toContain('no-drop');
    expect(row('mono').classList).toContain('no-drop');
    expect(row('cards').classList).toContain('no-drop');
    expect(row('deposits').classList).not.toContain('no-drop');
  });

  it('does not emit a move when dropped on a refused place or on itself', async () => {
    host.canDrop.set((move) => move.parent !== null && move.parent !== 'cash');
    await dragTo('deposits', 3, 0.5);
    await dragTo('banks', 2, 0.5);
    expect(host.moves).toEqual([]);
  });
});

describe('tree keyboard', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('does not offer drag when it is off', async () => {
    @Component({
      selector: 'ws-plain-host',
      imports: [Tree],
      template: `<ws-tree label="Папки" [nodes]="nodes" />`,
    })
    class Plain {
      readonly nodes = nodes;
    }
    const fixture = TestBed.createComponent(Plain);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    expect(document.querySelectorAll('.cdk-drag-disabled')).toHaveLength(5);
  });
});
