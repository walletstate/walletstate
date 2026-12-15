import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Tree, type TreeNode } from './tree';

const fiat = (ticker: string) => ({ type: 'Fiat' as const, ticker, scale: 2 });
const worth = { amount: '52111.5', asset: fiat('UAH'), approx: true, partial: false };

const nodes: readonly TreeNode[] = [
  {
    id: 'banks',
    label: 'Банки',
    worth: { ...worth, approx: false },
    children: [
      {
        id: 'usd',
        label: 'Mono USD',
        account: true,
        link: ['/accounts', 'usd'],
        pills: ['bank'],
        tickers: 'USD',
        tags: [{ key: 'owner', value: 'A' }],
        balances: [
          { asset: 'usd', value: '1240.75', shown: fiat('USD') },
          { asset: 'eur', value: '2', shown: fiat('EUR') },
        ],
        worth,
      },
      {
        id: 'black',
        label: 'Mono Black',
        account: true,
        link: ['/accounts', 'black'],
        balances: [{ asset: 'uah', value: '-6218.35', shown: fiat('UAH') }],
        worth: { ...worth, amount: '-6218.35', approx: false, exact: true },
      },
    ],
  },
];

@Component({
  selector: 'ws-tree-columns-host',
  imports: [Tree],
  template: `<ws-tree label="Рахунки" [nodes]="nodes" />`,
})
class Host {
  readonly nodes = nodes;
}

describe('tree rows and their columns', () => {
  let fixture: ComponentFixture<Host>;
  const row = (id: string) => document.querySelector<HTMLElement>(`.tree-item[data-id="${id}"]`)!;
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('keeps the balances and the worth of a leaf in cells of their own', () => {
    const leaf = row('usd');
    expect(leaf.querySelectorAll('.tree-balance > .tree-balances > .tree-amt')).toHaveLength(2);
    expect(text(leaf.querySelector('.tree-balance > .tree-worth'))).toContain('52 111,50');
    expect(leaf.querySelector('.tree-balances .tree-worth')).toBeNull();
  });

  it('shows an account that holds only the reporting currency in the value cell alone', () => {
    const leaf = row('black');
    expect(leaf.querySelector('.tree-balances')).toBeNull();
    expect(text(leaf.querySelector('.tree-worth'))).toContain('6 218,35');
    expect(leaf.querySelector('.tree-worth.row-balance')).toBeNull();
    expect(text(leaf.querySelector('.tree-worth'))).not.toContain('≈');
  });

  it('puts the sum of a folder in the worth cell and has no balances cell', () => {
    const folder = row('banks');
    expect(folder.querySelector('.tree-balances')).toBeNull();
    expect(text(folder.querySelector('.tree-worth'))).toContain('52 111,50');
  });

  it('keeps every item of a wrapped row: name, pills, tickers, tags, balances and worth', () => {
    const leaf = row('usd');
    expect(text(leaf.querySelector('.tree-name > .tree-label'))).toBe('Mono USD');
    expect(text(leaf.querySelector('.tree-name > .tree-meta'))).toBe('bankUSD');
    expect(leaf.querySelector('.tree-details > .tag-tree-tags button.tag-link')).not.toBeNull();
    expect(leaf.querySelectorAll('.tree-amt')).toHaveLength(2);
    expect(leaf.querySelector('.tree-worth')).not.toBeNull();
  });

  it('keeps the caret and the icon outside the name, so the name cell can be a column', () => {
    const leaf = row('usd');
    expect(leaf.querySelector(':scope > .tree-caret')).not.toBeNull();
    expect(leaf.querySelector(':scope > .tree-icon')).not.toBeNull();
    expect(leaf.querySelector('.tree-name .tree-caret, .tree-name .tree-icon')).toBeNull();
  });
});
