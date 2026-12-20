import type { AssetId } from '../../api/generated';
import type { AmountAsset } from '../format/amount';
import { flowUnpriced, leftItems, pointUnpriced } from './unpriced';

const usd = '2' as AssetId;
const unit = (id: AssetId): AmountAsset =>
  ({ type: 'fiat', ticker: id === usd ? 'USD' : 'UAH', symbol: id === usd ? '$' : '₴' }) as never;

describe('what has no price', () => {
  it('names the assets of a net worth point with their amounts', () => {
    expect(pointUnpriced({ unconverted: [{ asset: usd, amount: '100' }] }, unit)).toEqual([
      { id: usd, unit: unit(usd), amount: '100', note: null },
    ]);
    expect(pointUnpriced(undefined, unit)).toEqual([]);
  });

  it('tells income from expenses only where both are there', () => {
    const both = leftItems([{ asset: usd, income: '5', expenses: '2' }], unit);
    expect(both).toHaveLength(2);
    expect(both.every((i) => i.note !== null)).toBe(true);
    const one = leftItems([{ asset: usd, income: '0', expenses: '2' }], unit);
    expect(one).toEqual([{ id: usd, unit: unit(usd), amount: '2', note: null }]);
    expect(
      leftItems(
        [{ asset: usd, income: '0', expenses: '2' }],
        unit,
        ['expenses', 'income'],
        undefined,
        true,
      )[0]?.note,
    ).not.toBeNull();
  });

  it('adds up what the points of the shown sides lack, per asset', () => {
    const points = [
      { unconverted: [{ asset: usd, income: '0', expenses: '2' }] },
      { unconverted: [{ asset: usd, income: '9', expenses: '3' }] },
    ];
    expect(flowUnpriced(points, unit, ['expenses'])).toEqual([
      { id: usd, unit: unit(usd), amount: '5', note: null },
    ]);
    expect(flowUnpriced(points, unit, ['income'])[0]?.amount).toBe('9');
  });
});
