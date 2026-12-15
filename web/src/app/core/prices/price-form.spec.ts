import type { AssetId, PriceId, PriceView } from '../../api/generated';
import { blankPrice, modelOf, priceBody } from './price-form';
import { priceLine, priceText } from './price-line';

const usd = '1' as AssetId;
const uah = '2' as AssetId;
const zone = 'Europe/Kyiv';

const stored = (base: AssetId, quote: AssetId, value: string): PriceView => ({
  id: '9' as PriceId,
  base,
  quote,
  at: '2026-11-20T10:00:00Z',
  value,
  source: 'Manual',
});

describe('price direction', () => {
  it('shows a price in the direction whose value is at least one', () => {
    expect(priceLine(stored(usd, uah, '41.52'))).toMatchObject({
      unit: usd,
      counter: uah,
      value: '41.52',
      inverted: false,
    });
    expect(priceLine(stored(uah, usd, '0.025'))).toMatchObject({
      unit: usd,
      counter: uah,
      value: '40',
      inverted: true,
    });
  });

  it('rounds a long derived value to eight decimal places', () => {
    const line = priceLine(stored(usd, uah, '43.47826086956521739130434782608696'));
    const text = priceText(line, { ticker: 'USD', symbol: '$' }, { ticker: 'UAH', symbol: '₴' });
    expect(text.replace(/\s/g, ' ')).toBe('1 $ = 43,47826087 ₴');
  });

  it('writes the price like the person reads it', () => {
    const line = priceLine(stored(usd, uah, '41.5'));
    const text = priceText(line, { ticker: 'USD', symbol: '$' }, { ticker: 'UAH', symbol: '₴' });
    expect(text.replace(/\s/g, ' ')).toBe('1 $ = 41,50 ₴');
    const btc = priceText(
      { unit: usd, counter: uah, value: '91000', inverted: false },
      { ticker: 'BTC' },
      { ticker: 'USD', symbol: '$' },
    );
    expect(btc.replace(/\s/g, ' ')).toBe('1 BTC = 91 000,00 $');
  });
});

describe('price form', () => {
  const now = '2026-11-20T10:00:00Z';

  it('makes the asset of the page the base when written forward', () => {
    const model = { ...blankPrice(uah, now, zone), value: '41,2' };
    expect(priceBody(model, usd, zone)).toMatchObject({ base: usd, quote: uah, value: '41.2' });
  });

  it('makes the asset of the page the quote when written the other way', () => {
    const model = { ...blankPrice(uah, now, zone), direction: 'inverse' as const, value: '0,025' };
    expect(priceBody(model, usd, zone)).toMatchObject({ base: uah, quote: usd, value: '0.025' });
  });

  it('reads a stored price back in the direction it was entered', () => {
    expect(modelOf(stored(usd, uah, '41.5'), usd, zone)).toMatchObject({
      counter: uah,
      direction: 'forward',
      value: '41,5',
    });
    expect(modelOf(stored(uah, usd, '0.025'), usd, zone)).toMatchObject({
      counter: uah,
      direction: 'inverse',
      value: '0,025',
    });
  });

  it('keeps the stored instant when the moment was not touched', () => {
    const price = { ...stored(usd, uah, '41.5'), at: '2026-11-20T10:00:30Z' };
    const model = modelOf(price, usd, zone);
    expect(priceBody(model, usd, zone, price).at).toBe('2026-11-20T10:00:30Z');
  });
});
