import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach } from 'vitest';

import { account, asset, walletAsset } from '../../../testing/fake-api';
import {
  $,
  all,
  allocation,
  amountsOf,
  books,
  cardOf,
  cleanUp,
  netWorth,
  openWith,
  settle,
  valueAssets,
  wordsOf,
} from '../../../testing/home-fixture';

const plain = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
const rows = () => all('.alloc-row').map(plain);
const middle = () => plain($('.ring-middle'));
const link = (name: string) =>
  all<HTMLAnchorElement>('.dash-alloc a').find((a) => a.textContent?.trim() === name)!;

function valued() {
  const b = books();
  valueAssets(b);
  return b;
}

describe('«Розподіл балансу»', () => {
  afterEach(cleanUp);

  it('draws the rings with their legend: the exact total above, a short one in the middle', async () => {
    const b = valued();
    await openWith(b, [allocation({ groupBy: 'Accounts' }, { title: 'Розподіл' })]);
    expect(amountsOf('Розподіл')[0]).toBe('9 650,00 ₴');
    expect(wordsOf('Розподіл')).toContain('За рахунками');
    expect(middle()).toBe('9,65 тис. ₴Разом');
    expect(rows()).toEqual([
      'Bank USD USD 4 150,00 ₴43 %',
      'Mono Black UAH 4 000,00 ₴41 %',
      'Bank UAH UAH 1 000,00 ₴10 %',
      'Готівка UAH 500,00 ₴5 %',
    ]);
  });

  it('Assets alone: one ring and the list of the top categories', async () => {
    const b = valued();
    await openWith(b, [allocation({ groupBy: 'Assets' }, { title: 'Активи' })]);
    expect(all('ws-ring-chart')).toHaveLength(1);
    expect(all('ws-double-ring')).toHaveLength(0);
    expect(all('.dash-top li').map(plain)).toEqual(['UAH 5 500,00 ₴57 %', 'USD 4 150,00 ₴43 %']);
  });

  it('Marking a group by focus on its row marks its sectors and shows its share', async () => {
    const b = valued();
    await openWith(b, [allocation({}, { title: 'Типи' })]);
    link('UAH').focus();
    await settle();
    expect(middle()).toBe('57 %UAH');
    expect(all('.ring-slice.is-marked')).toHaveLength(2);
    expect(all('.alloc-row.is-marked')).toHaveLength(2);
    link('UAH').blur();
    await settle();
    expect(middle()).toBe('9,65 тис. ₴Разом');
    all('.alloc-row')[0]!.dispatchEvent(new Event('pointerenter'));
    await settle();
    expect(middle()).toBe('100 %Фіатна валюта');
    expect(all('.ring-slice.is-marked')).toHaveLength(3);
  });

  it('From the legend: an account and an asset open their pages', async () => {
    const b = valued();
    await openWith(b, [allocation({ groupBy: 'Accounts' }, { title: 'Рахунки' })]);
    const router = TestBed.inject(Router);
    expect(link('Mono Black').getAttribute('href')).toBe(`/accounts/${b.monoBlack.id}`);
    expect(
      all<HTMLAnchorElement>('.dash-alloc a.alloc-part').map((a) => a.getAttribute('href')),
    ).toContain(`/assets/${b.usd.id}`);
    link('Mono Black').click();
    await settle();
    expect(router.url).toBe(`/accounts/${b.monoBlack.id}`);
    await router.navigateByUrl('/home');
    await settle();
    link('USD').click();
    await settle();
    expect(router.url).toBe(`/assets/${b.usd.id}`);
  });

  it('The same as the net worth beside it, and debts are named under the rings', async () => {
    const b = valued();
    const card = b.monoBlack.id;
    b.state.valuation = {
      ...b.state.valuation!,
      total: '1650',
      accounts: b.state.valuation!.accounts.map((a) =>
        a.account === card
          ? { ...a, total: '-4000', assets: [{ asset: b.uah.id, amount: '-4000', value: '-4000' }] }
          : a,
      ),
    };
    b.state.valuations = { ...b.state.valuations, [b.uah.id]: b.state.valuation };
    await openWith(b, [
      netWorth({ folders: [b.banks.id] }, { title: 'Чиста' }),
      allocation({ groupBy: 'Accounts', folders: [b.banks.id] }, { title: 'Поділ' }),
    ]);
    expect(amountsOf('Чиста')).toEqual(['1 150,00 ₴']);
    expect(amountsOf('Поділ')[0]).toBe('1 150,00 ₴');
    expect(wordsOf('Поділ')).toContain('Нижче нуля, без частки: Mono Black · UAH −4 000,00 ₴');
    expect(wordsOf('Поділ')).toContain('Сектори разом — 5 150,00 ₴');
  });

  it('Nothing above zero: no rings, the total and the names', async () => {
    const b = valued();
    b.state.valuation = {
      ...b.state.valuation!,
      accounts: [
        {
          account: b.monoBlack.id,
          total: '-5000',
          unconverted: [],
          ownPriced: [],
          assets: [{ asset: b.uah.id, amount: '-5000', value: '-5000' }],
        },
      ],
    };
    b.state.valuations = { ...b.state.valuations, [b.uah.id]: b.state.valuation };
    await openWith(b, [
      allocation({ groupBy: 'Accounts', accounts: [b.monoBlack.id] }, { title: 'Борг' }),
    ]);
    expect(all('.ring')).toHaveLength(0);
    expect(amountsOf('Борг')[0]).toBe('−5 000,00 ₴');
    expect(wordsOf('Борг')).toContain('Mono Black · UAH');
    expect(wordsOf('Борг')).not.toContain('Сектори разом');
  });

  it('says there is nothing to split without balances', async () => {
    const b = books();
    await openWith(b, [allocation({}, { title: 'Порожньо' })]);
    expect(wordsOf('Порожньо')).toContain('Тут ще немає залишків, які можна поділити.');
  });

  it('Own prices and no price', async () => {
    const b = valued();
    const bond = asset('BOND', 'ОВДП 2027', 'Bond');
    const flat = asset('Квартира', 'Квартира', 'RealEstate');
    b.state.assets = [...b.state.assets, bond, flat];
    b.state.walletAssets = [...b.state.walletAssets, walletAsset(bond), walletAsset(flat)];
    const market = {
      ...b.state.valuation!,
      total: '100',
      accounts: [
        {
          account: b.cash.id,
          total: '100',
          unconverted: [{ asset: flat.id, amount: '1' }],
          ownPriced: [bond.id],
          assets: [
            { asset: bond.id, amount: '1', value: '100' },
            { asset: flat.id, amount: '1', value: null },
          ],
        },
      ],
      unconverted: [{ asset: flat.id, amount: '1' }],
      ownPriced: [bond.id],
    };
    b.state.valuationsMarket = { reporting: market };
    await openWith(b, [allocation({ prices: 'Market' }, { title: 'Ціни' })]);
    expect(wordsOf('Ціни')).toContain('за ринковими цінами');
    expect(rows()).toEqual(['Облігація ОВДП 2027 100,00 ₴100 %']);
    expect(wordsOf('Ціни')).toContain('За власними цінами: ОВДП 2027');
    expect(wordsOf('Ціни')).toContain('Не враховано: 1 Квартира · вказати ціну');
  });

  it('No currency: offers to choose one', async () => {
    const b = valued();
    b.state.displayAsset = null;
    await openWith(b, [allocation({}, { title: 'Без валюти' })]);
    expect(wordsOf('Без валюти')).toContain('Щоб поділити баланс, виберіть валюту.');
    expect(cardOf('Без валюти').querySelector('button')?.textContent?.trim()).toBe('Налаштувати');
  });

  it('a chosen folder that was deleted, or that is empty, never shows the whole wallet', async () => {
    const b = valued();
    const gone = '99999' as typeof b.banks.id;
    b.state.accounts = b.state.accounts.map((a) =>
      a.folder === b.banks.id ? { ...a, folder: null } : a,
    );
    await openWith(b, [
      allocation({ folders: [gone] }, { title: 'Видалена' }),
      allocation({ folders: [b.banks.id] }, { title: 'Порожня' }),
    ]);
    expect(wordsOf('Видалена')).toContain('Вибраних рахунків і папок більше немає.');
    expect(wordsOf('Порожня')).toContain('Тут ще немає залишків, які можна поділити.');
    expect(all('.ring')).toHaveLength(0);
  });

  it('More than eight groups: «Решта» counts them, and a retired account is marked', async () => {
    const b = valued();
    const many = Array.from({ length: 10 }, (_, i) => ({
      ...account(`Рахунок ${i + 1}`, 'Asset'),
      isActive: i !== 0,
    }));
    b.state.accounts = [...b.state.accounts, ...many];
    const assets = (v: number) => [{ asset: b.uah.id, amount: `${v}`, value: `${v}` }];
    b.state.valuation = {
      ...b.state.valuation!,
      accounts: many.map((a, i) => ({
        account: a.id,
        total: `${1000 - i * 100}`,
        unconverted: [],
        ownPriced: [],
        assets: assets(1000 - i * 100),
      })),
    };
    b.state.valuations = { ...b.state.valuations, [b.uah.id]: b.state.valuation };
    await openWith(b, [allocation({ groupBy: 'Accounts' }, { title: 'Багато' })]);
    expect(rows()).toHaveLength(9);
    expect(rows()[0]).toContain('Рахунок 1 архів');
    expect(rows()[8]).toBe('Решта: 2 рахунки300,00 ₴5 %');
  });
});
