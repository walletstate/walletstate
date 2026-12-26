import { asset, folder, walletAsset } from '../../../testing/fake-api';
import {
  amountsOf,
  balances,
  books,
  cardOf,
  cleanUp,
  netWorth,
  openWith,
  placeholder,
  wordsOf,
  all,
  $,
  text,
} from '../../../testing/home-fixture';

describe('the cards of «Головна»', () => {
  afterEach(cleanUp);

  describe('Net worth card', () => {
    it('Net worth in three currencies: shows the figures GET /api/valuation gives', async () => {
      const b = books();
      const eur = asset('EUR', 'Євро', 'Fiat');
      b.state.assets = [...b.state.assets, eur];
      b.state.walletAssets = [...b.state.walletAssets, walletAsset(eur)];
      b.state.valuations = {
        ...b.state.valuations,
        [eur.id]: { ...b.state.valuations![b.usd.id]!, asset: eur.id, total: '214.44' },
      };
      await openWith(b, [
        netWorth({ currencies: [b.uah.id, b.usd.id, eur.id] }, { title: 'Чиста вартість' }),
      ]);
      const shown = amountsOf('Чиста вартість');
      expect(shown.slice(0, 2)).toEqual(['9 650,00 ₴', '232,53 $']);
      expect(shown[2]).toContain('214,44');
      expect(shown).toHaveLength(3);
      expect(b.state.calls).toContain('GET /api/valuation');
    });

    it('Priced in one of the currencies: names the sum that misses the asset', async () => {
      const b = books();
      const inUsd = b.state.valuations![b.usd.id]!;
      b.state.valuations = {
        ...b.state.valuations,
        [b.usd.id]: {
          ...inUsd,
          total: '100',
          unconverted: [{ asset: b.uah.id, amount: '5500' }],
        },
      };
      await openWith(b, [netWorth({ currencies: [b.uah.id, b.usd.id] }, { title: 'Разом' })]);
      expect(wordsOf('Разом')).toContain('5 500,00 ₴ (у сумі в $) · вказати ціну');
    });

    it('uses the reporting currency when no currency is chosen', async () => {
      const b = books();
      await openWith(b, [netWorth({}, { title: 'Чиста вартість' })]);
      expect(amountsOf('Чиста вартість')).toEqual(['9 650,00 ₴']);
    });

    it('Only some accounts: sums the folder', async () => {
      const b = books();
      await openWith(b, [
        netWorth({ folders: [b.banks.id], currencies: [b.uah.id] }, { title: 'Банки' }),
      ]);
      expect(amountsOf('Банки')).toEqual(['9 150,00 ₴']);
    });

    it('Only some accounts: a folder and an account outside it', async () => {
      const b = books();
      await openWith(b, [
        netWorth(
          { accounts: [b.cash.id], folders: [b.banks.id], currencies: [b.uah.id] },
          { title: 'Усе' },
        ),
      ]);
      expect(amountsOf('Усе')).toEqual(['9 650,00 ₴']);
    });

    it('Only some accounts: two accounts', async () => {
      const b = books();
      await openWith(b, [
        netWorth(
          { accounts: [b.monoBlack.id, b.bankUah.id], currencies: [b.uah.id] },
          { title: 'Дві' },
        ),
      ]);
      expect(amountsOf('Дві')).toEqual(['5 000,00 ₴']);
    });

    it('Unpriced asset: lists what has no price beside the figures', async () => {
      const b = books();
      const flat = asset('Квартира', 'Квартира', 'RealEstate');
      b.state.assets = [...b.state.assets, flat];
      b.state.walletAssets = [...b.state.walletAssets, walletAsset(flat)];
      b.state.valuation = {
        ...b.state.valuation!,
        total: '5000',
        accounts: [
          { account: b.monoBlack.id, total: '4000', unconverted: [], ownPriced: [], assets: [] },
          {
            account: b.bankUah.id,
            total: '1000',
            unconverted: [{ asset: flat.id, amount: '1' }],
            ownPriced: [],
            assets: [],
          },
        ],
        unconverted: [{ asset: flat.id, amount: '1' }],
      };
      b.state.valuations = {};
      await openWith(b, [netWorth({ folders: [b.banks.id] }, { title: 'Банки' })]);
      expect(amountsOf('Банки')[0]).toBe('5 000,00 ₴');
      expect(wordsOf('Банки')).toContain('Не враховано: 1 Квартира · вказати ціну');
      expect($('.dash-note').textContent).toMatch(/^\s*Не враховано:\s+1/);
      const link = $<HTMLAnchorElement>('ws-dash-card a');
      expect(link.getAttribute('href')).toBe(`/assets/${flat.id}`);
    });

    it('offers the reporting currency in the settings when there is none', async () => {
      const b = books();
      b.state.displayAsset = null;
      await openWith(b, [netWorth({}, { title: 'Чиста вартість' })]);
      expect(wordsOf('Чиста вартість')).toContain('валюту звітності в «Налаштуваннях»');
      expect($<HTMLAnchorElement>('ws-dash-card a').getAttribute('href')).toBe('/settings');
      expect(all('.dash-figure')).toHaveLength(0);
    });

    it('is named «Чиста вартість» without a title', async () => {
      const b = books();
      await openWith(b, [netWorth()]);
      expect(text(all('ws-dash-card h3'))).toEqual(['Чиста вартість']);
    });
  });

  describe('Balances card', () => {
    it('Folder and account: a folder sums its accounts per asset and is valued', async () => {
      const b = books();
      await openWith(b, [
        balances(
          { folders: [b.banks.id], accounts: [b.cash.id], currency: b.uah.id },
          { title: 'Баланси' },
        ),
      ]);
      expect(text(all('.dash-line-name'))).toEqual(['Банки', 'Готівка']);
      const lines = all('.dash-line');
      expect(text(Array.from(lines[0]!.querySelectorAll<HTMLElement>('.amount')))).toEqual([
        '5 000,00 ₴',
        '100,00 $',
        '9 150,00 ₴',
      ]);
      expect(text(all('.dash-line-value'))).toEqual(['≈ 9 150,00 ₴']);
      expect(text(Array.from(lines[1]!.querySelectorAll<HTMLElement>('.amount')))).toEqual([
        '500,00 ₴',
      ]);
    });

    it('shows no value when the only balance is already in the currency', async () => {
      const b = books();
      await openWith(b, [balances({ accounts: [b.cash.id], currency: b.uah.id })]);
      expect(all('.dash-line-value')).toHaveLength(0);
    });

    it('has no value without a currency', async () => {
      const b = books();
      await openWith(b, [balances({ folders: [b.banks.id] })]);
      expect(all('.dash-line-value')).toHaveLength(0);
      expect(b.state.calls).not.toContain('GET /api/valuation');
    });

    it('with nothing chosen shows the top-level folders and accounts outside folders', async () => {
      const b = books();
      await openWith(b, [balances()]);
      expect(text(all('.dash-line-name'))).toEqual(['Банки', 'Готівка']);
    });

    it('Folders of the same name: a folder inside another is named by its path', async () => {
      const b = books();
      const privat = folder('Приват', null, { idx: 1 });
      const cards = [folder('Картки', b.banks), folder('Картки', privat)];
      b.state.folders = [...b.state.folders, privat, ...cards];
      await openWith(b, [balances({ folders: cards.map((f) => f.id) })]);
      expect(text(all('.dash-line-name'))).toEqual(['Банки › Картки', 'Приват › Картки']);
    });

    it('links an account to its page and gives a folder no link', async () => {
      const b = books();
      await openWith(b, [balances({ folders: [b.banks.id], accounts: [b.cash.id] })]);
      expect(all('a.dash-line-name').map((a) => a.getAttribute('href'))).toEqual([
        `/accounts/${b.cash.id}`,
      ]);
    });

    it('gives an account inside a chosen folder no line of its own', async () => {
      const b = books();
      await openWith(b, [balances({ folders: [b.banks.id], accounts: [b.monoBlack.id] })]);
      expect(text(all('.dash-line-name'))).toEqual(['Банки']);
    });

    it('Account retired later: a chosen retired account is shown with the mark «архів»', async () => {
      const b = books();
      await openWith(b, [balances({ accounts: [b.retired.id] })]);
      expect(text(all('.dash-line-name'))).toEqual(['Privat архів']);
      expect(text(all('.dash-line .amount'))).toEqual(['0,00 ₴']);
    });

    it('leaves out a retired account without a balance unless it was chosen', async () => {
      const b = books();
      await openWith(b, [balances({ folders: [], accounts: [] })]);
      expect(text(all('.dash-line-name'))).toEqual(['Банки', 'Готівка']);
    });

    it('says there are no balances when there is no line', async () => {
      const b = books();
      b.state.accounts = b.state.accounts.filter((a) => a.type !== 'Asset');
      b.state.folders = [];
      await openWith(b, [balances({}, { title: 'Баланси' })]);
      expect(wordsOf('Баланси')).toBe('На цих рахунках немає залишків.');
    });
  });

  describe('Card states', () => {
    it('One card fails: the others keep working', async () => {
      const b = books();
      b.state.failing = ['GET /api/valuation'];
      await openWith(b, [
        netWorth({}, { title: 'Чиста вартість' }),
        balances({ folders: [b.banks.id] }, { title: 'Баланси' }),
      ]);
      expect(wordsOf('Чиста вартість')).toBe('Не вдалося завантажити. Спробувати ще раз');
      expect(text(Array.from(cardOf('Баланси').querySelectorAll('.dash-line-name')))).toEqual([
        'Банки',
      ]);
      b.state.failing = [];
      all<HTMLButtonElement>('ws-dash-card button')
        .find((x) => x.textContent?.trim() === 'Спробувати ще раз')
        ?.click();
      await new Promise((r) => setTimeout(r, 60));
      expect(amountsOf('Чиста вартість')).toEqual(['9 650,00 ₴']);
    });

    it('Chosen folder was deleted: says so and shows no sum, never the whole wallet', async () => {
      const b = books();
      const gone = '99999' as typeof b.banks.id;
      await openWith(b, [netWorth({ folders: [gone] }, { title: 'Старі картки' })]);
      expect(wordsOf('Старі картки')).toBe('Вибраних рахунків і папок більше немає. Налаштувати');
      expect(all('.dash-figure')).toHaveLength(0);
    });

    it('does the same for balances', async () => {
      const b = books();
      const gone = '99999' as typeof b.cash.id;
      await openWith(b, [balances({ accounts: [gone] }, { title: 'Баланси' })]);
      expect(wordsOf('Баланси')).toContain('більше немає');
      expect(all('.dash-line')).toHaveLength(0);
    });

    it('a chosen folder that exists but holds nothing is not «gone»', async () => {
      const b = books();
      const empty = b.banks.id;
      b.state.accounts = b.state.accounts.map((a) =>
        a.folder === empty ? { ...a, folder: null } : a,
      );
      await openWith(b, [
        netWorth({ folders: [empty], currencies: [b.uah.id] }, { title: 'Банки' }),
      ]);
      expect(amountsOf('Банки')).toEqual(['0,00 ₴']);
    });

    it('shows a type this page does not know as a message and keeps it', async () => {
      const b = books();
      const unknown = {
        width: 12,
        height: 2,
        content: { type: 'Sparkline', series: [] },
      } as never;
      await openWith(b, [unknown]);
      expect(wordsOf('Картка нового типу')).toContain('Оновіть сторінку');
    });

    it('Card of a newer version: says it cannot be shown and that its settings are kept', async () => {
      const b = books();
      await openWith(b, [
        netWorth({ currencies: [b.uah.id] }, { title: 'Чиста вартість' }),
        placeholder(1, 'Sparkline'),
        placeholder(2, 'Allocation'),
        placeholder(3, 'Allocation', { title: 'Мої цілі' }),
        placeholder(4, null, { title: ' ' }),
      ]);
      expect(text(all('ws-dash-card h3'))).toEqual([
        'Чиста вартість',
        'Картка нового типу',
        'Розподіл балансу',
        'Мої цілі',
        'Картка нового типу',
      ]);
      expect(wordsOf('Чиста вартість')).toContain('₴');
      expect(wordsOf('Мої цілі')).toContain('Ця версія застосунку не може показати цю картку.');
      expect(wordsOf('Мої цілі')).toContain('Її налаштування збережено');
      expect(wordsOf('Мої цілі')).not.toContain('Оновіть сторінку');
      expect(all('.dash-message button')).toHaveLength(0);
    });
  });
});
