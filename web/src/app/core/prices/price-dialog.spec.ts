import type { PriceView } from '../../api/generated';
import type { PriceDialogData } from './price-dialog';
import type { PricesStore } from './prices-store';

const store = {} as PricesStore;
const price = {} as PriceView;

describe('the data of the price dialog', () => {
  it('takes a price only together with the asset it is seen from', () => {
    const base = { store, choices: [], market: true } as const;
    const asset = { id: '1' as never, ticker: 'USD' };

    // A new price may come without an asset (the dialog asks for it), or with one.
    const askAsset: PriceDialogData = { ...base };
    const withAsset: PriceDialogData = { ...base, asset };
    const edit: PriceDialogData = { ...base, asset, price };
    expect([askAsset, withAsset, edit]).toHaveLength(3);

    // @ts-expect-error a price to change has no asset to be seen from
    const orphan: PriceDialogData = { ...base, price };
    expect(orphan).toBeDefined();
  });
});
