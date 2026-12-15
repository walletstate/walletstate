import type { AccountId, EntryId, HoldingPayment } from '../../api/generated';
import { part, paymentOf } from '../../../testing/fake-holdings';
import { addsUp, differenceFrom, grossFor, linkBody, linkModel, linkedNet } from './link-form';

const coupon = paymentOf(
  { date: '2026-06-10', type: 'Coupon', asset: '10' as never, forecast: false },
  [],
);
const redemption: Pick<HoldingPayment, 'date' | 'type'> = {
  date: '2026-12-09',
  type: 'Redemption',
};
const computed = part('Due', {
  account: '2' as AccountId,
  gross: '1000',
  taxes: ['180'],
  net: '820',
  payoutAccount: '3' as AccountId,
});

describe('link amounts', () => {
  it('keeps the computed taxes and sets the gross to the inflow plus them', () => {
    const model = linkModel('819.5', computed, coupon, 1);
    expect(model).toEqual({ gross: '999,5', taxes: [{ amount: '180' }] });
    expect(linkedNet(model)).toBe('819.5');
    expect(addsUp(model, '819.5')).toBe(true);
    expect(differenceFrom('819.5', computed)).toBe('-0.5');
    expect(differenceFrom('820', computed)).toBe('0');
  });

  it('has no taxes for a redemption, and its gross is the inflow', () => {
    const model = linkModel('30000', part('Due', {}, true), redemption, 0);
    expect(model).toEqual({ gross: '30000', taxes: [] });
    expect(addsUp(model, '30000')).toBe(true);
  });

  it('does not add up until gross minus taxes is the inflow', () => {
    const model = linkModel('819.5', computed, coupon, 1);
    expect(addsUp({ ...model, gross: '1000' }, '819.5')).toBe(false);
    expect(addsUp({ ...model, gross: 'x' }, '819.5')).toBe(false);
    expect(addsUp({ gross: '999,50', taxes: [{ amount: '180,00' }] }, '819.5')).toBe(true);
  });

  it('follows the taxes with the gross while it is not edited', () => {
    expect(grossFor('819.5', [{ amount: '180' }, { amount: '50,5' }])).toBe('1050');
    expect(grossFor('819.5', [{ amount: 'x' }])).toBeNull();
  });

  it('sends the amounts of the link, taxes only for a taxable payment', () => {
    const chosen = { entry: '77' as EntryId, version: 2 };
    const model = linkModel('819.5', computed, coupon, 1);
    expect(linkBody(model, coupon, computed, chosen)).toEqual({
      date: '2026-06-10',
      type: 'Coupon',
      account: '2',
      entry: '77',
      version: 2,
      gross: '999.5',
      taxes: ['180'],
    });
    const body = linkBody({ gross: '30000', taxes: [] }, redemption, computed, chosen);
    expect(body.gross).toBe('30000');
    expect('taxes' in body).toBe(false);
  });
});
