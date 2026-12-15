import { CdkDrag } from '@angular/cdk/drag-drop';
import { Component } from '@angular/core';
import { By } from '@angular/platform-browser';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { Tree, type TreeNode } from './tree';

const nodes: readonly TreeNode[] = [
  {
    id: 'banks',
    label: 'Банки',
    children: [
      {
        id: 'mono',
        label: 'Mono',
        account: true,
        link: ['/accounts', 'mono'],
        tags: [{ key: 'bank', value: 'mono' }],
      },
    ],
  },
  {
    id: 'cash',
    label: 'Готівка',
    account: true,
    link: ['/accounts', 'cash'],
    balances: [
      { asset: 'uah', value: '10.123', shown: { type: 'Fiat', ticker: 'UAH', scale: 2 } },
      { asset: 'usd', value: '5', shown: { type: 'Fiat', ticker: 'USD', scale: 2 } },
    ],
  },
  { id: 'plain', label: 'Без сторінки', account: true },
];

@Component({
  selector: 'ws-tree-activation-host',
  imports: [Tree],
  template: `<ws-tree label="Рахунки" [nodes]="nodes" (tagApply)="tags.push($event)" />`,
})
class Host {
  readonly nodes = nodes;
  readonly tags: unknown[] = [];
}

@Component({ selector: 'ws-blank', template: '' })
class Blank {}

describe('tree row activation', () => {
  let navigate: ReturnType<typeof vi.spyOn>;
  let fixture: ComponentFixture<Host>;
  const row = (id: string) => document.querySelector<HTMLElement>(`.tree-item[data-id="${id}"]`)!;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(async () => {
    await fixture.whenStable();
    fixture.nativeElement.remove();
  });

  it('opens the page of a leaf when its row is clicked', () => {
    row('cash').click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/accounts', 'cash']);
  });

  it('opens the page of a leaf on Enter', () => {
    row('cash').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/accounts', 'cash']);
  });

  it('toggles a folder and does not navigate', () => {
    row('banks').click();
    fixture.detectChanges();
    expect(row('banks').classList).toContain('collapsed');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not navigate from a leaf without a page', () => {
    row('plain').click();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not navigate again for a click on the label link or a tag', () => {
    row('cash').querySelector<HTMLElement>('a.tree-label')!.click();
    row('mono').querySelector<HTMLElement>('button.tag-link')!.click();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps the full value of a balance that is not the last one', () => {
    const first = row('cash').querySelector<HTMLElement>(
      '.tree-balance > .tree-balances > .tree-amt > .amount',
    )!;
    expect(first.dataset['full']).toContain('10,123');
    expect(first.getAttribute('tabindex')).toBe('0');
  });

  it('ignores clicks with a modifier key or another button', () => {
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }])
      row('cash').dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
    row('cash').dispatchEvent(new MouseEvent('click', { bubbles: true, button: 1 }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('ignores the click that follows a drag', () => {
    const drag = fixture.debugElement.query(By.directive(CdkDrag)).injector.get(CdkDrag);
    drag.ended.emit({
      source: drag,
      distance: { x: 0, y: 0 },
      dropPoint: { x: 0, y: 0 },
      event: new MouseEvent('mouseup'),
    });
    row('cash').click();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps a leaf row with the design classes: body with label and details', () => {
    expect(row('mono').classList).toContain('tree-leaf');
    expect(row('mono').querySelector('.tree-body > .tree-name > .tree-label')).not.toBeNull();
    expect(row('mono').querySelector('.tree-body > .tree-details .tag-tree-tags')).not.toBeNull();
    expect(row('plain').querySelector('.tree-details')).toBeNull();
  });
});
