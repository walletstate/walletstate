import cases from '../../../../../design/components/amount-cases.json';
import { formatAmount, shortAmount } from './amount';

const plain = (s: string) => s.replaceAll(' ', ' ');

describe('formatAmount', () => {
  it.each(cases)(
    'formats $value like the design-system reference',
    ({ value, asset, shown, full, perUnit }) => {
      const result = formatAmount(value, asset, { perUnit: perUnit === true });
      expect(plain(result.shown)).toBe(shown);
      expect(plain(result.full)).toBe(full);
      expect(result.shown).not.toContain(' ');
    },
  );

  const bond = { type: 'Bond', ticker: 'UA4000238968', scale: 0 };
  const fiat = { type: 'Fiat', ticker: 'USD', symbol: '$', scale: 2 };

  it.each([
    ['1.306285140000000000', { type: 'Crypto', ticker: 'ETH', scale: 18 }, '1,30628514 ETH'],
    ['7.382500', { type: 'Crypto', ticker: 'USDT', scale: 6 }, '7,3825 USDT'],
    ['0.000000000', { type: 'Crypto', ticker: 'SOL', scale: 9 }, '0 SOL'],
    ['50', bond, '50 UA4000238968'],
    ['120', fiat, '120,00 $'],
    ['2.50', { ticker: 'XYZ', scale: 4 }, '2,5000 XYZ'],
  ])('trims by the asset type: %s', (value, asset, shown) => {
    const result = formatAmount(value, asset);
    expect(plain(result.shown)).toBe(shown);
    expect(plain(result.full)).toBe(shown);
  });

  it('keeps the sign of a value that rounds to zero and its full digits', () => {
    const result = formatAmount('-0.000000001', { type: 'Crypto', ticker: 'ETH' });
    expect(plain(result.shown)).toBe('−0 ETH');
    expect(plain(result.full)).toBe('−0,000000001 ETH');
  });

  it('shows the full stored digits of a fiat amount', () => {
    const result = formatAmount('1234567.891', fiat);
    expect(plain(result.shown)).toBe('1 234 567,89 $');
    expect(plain(result.full)).toBe('1 234 567,891 $');
  });
});

describe('shortAmount', () => {
  const uah = { type: 'Fiat', ticker: 'UAH', symbol: '₴', scale: 2 };

  it.each([
    ['476580', uah, '477 тис. ₴'],
    ['17113400.55', uah, '17,1 млн ₴'],
    ['842.5', uah, '843 ₴'],
    ['-12300', uah, '−12,3 тис. ₴'],
    ['0', uah, '0 ₴'],
    ['1.23456', { type: 'Crypto', ticker: 'BTC', scale: 8 }, '1,23 BTC'],
  ])('%s', (value, asset, shown) => {
    expect(shortAmount(value, asset).replace(/\s/g, ' ')).toBe(shown);
  });
});
