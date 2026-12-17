import type { AssetId } from '../../api/generated';
import { account } from '../../../testing/fake-api';
import { entry } from '../../../testing/fake-entries';
import { amountError, blankModel, headerOf, modelOf } from './entry-form';

const uah = '1' as AssetId;

describe('entry form', () => {
  it('keeps the instant, seconds included, while the date and time are not changed', () => {
    const e = entry([], { datetime: '2026-11-26T10:00:37.250Z' });
    const m = modelOf(e, null, '2026-11-26T12:00:00Z', 'UTC');
    expect(m.datetime).toBe('2026-11-26T10:00');
    expect(headerOf(m, 'UTC', { instant: e.datetime }).datetime).toBe('2026-11-26T10:00:37.250Z');
    expect(
      headerOf({ ...m, datetime: '2026-11-26T10:05' }, 'UTC', { instant: e.datetime }).datetime,
    ).toBe('2026-11-26T10:05:00.000Z');
    expect(headerOf(m, 'UTC').datetime).toBe('2026-11-26T10:00:00.000Z');
  });

  it('keeps the tags of postings on the advanced lines', () => {
    const a = account('A');
    const b = account('B');
    const e = entry(
      [
        [a, uah, '-5'],
        [b, uah, '5'],
      ],
      {},
    );
    const tagged = {
      ...e,
      postings: e.postings.map((p, i) =>
        i === 0 ? { ...p, tags: [{ key: 'trip', value: 'oslo' }] } : p,
      ),
    };
    const m = modelOf(tagged, null, '2026-11-26T12:00:00Z', 'UTC');
    expect(m.lines.map((l) => l.tags)).toEqual([[{ name: 'trip', value: 'oslo' }], []]);
    expect(blankModel('UTC', '2026-11-26T12:00:00Z').lines.map((l) => l.tags)).toEqual([[], []]);
  });
});

describe('amount within the asset scale', () => {
  it('refuses more decimal places than the scale', () => {
    expect(amountError('12,345', false, 2)).toBe('Не більше 2 знаків після коми.');
    expect(amountError('12,34', false, 2)).toBeNull();
    expect(amountError('12', false, 2)).toBeNull();
    expect(amountError('-0,001', true, 2)).toBe('Не більше 2 знаків після коми.');
  });

  it('does not count trailing zeros: 12,340 is the number 12,34', () => {
    expect(amountError('12,340', false, 2)).toBeNull();
    expect(amountError('12,3450', false, 2)).toBe('Не більше 2 знаків після коми.');
  });

  it('accepts up to 18 decimal places when the asset has no scale', () => {
    expect(amountError('0,123456789012345678')).toBeNull();
    expect(amountError('0,1234567890123456789')).toBe('Не більше 18 знаків після коми.');
    expect(amountError('0,123456789012345678', false, undefined)).toBeNull();
  });

  it('accepts an amount the edited entry already has, however fine', () => {
    expect(amountError('0,123456789', false, 8, true)).toBeNull();
    expect(amountError('0,123456789', false, 8, false)).toBe('Не більше 8 знаків після коми.');
    expect(amountError('0,123456789', false, 8)).toBe('Не більше 8 знаків після коми.');
  });

  it('words the limit in the plural form of the scale', () => {
    expect(amountError('0,12', false, 1)).toBe('Не більше 1 знака після коми.');
    expect(amountError('0,123', false, 2)).toBe('Не більше 2 знаків після коми.');
    expect(amountError('0,12345', false, 4)).toBe('Не більше 4 знаків після коми.');
    expect(amountError('0,123456', false, 5)).toBe('Не більше 5 знаків після коми.');
    expect(amountError('0,5', false, 0)).toBe('Введіть ціле число.');
    expect(amountError('5', false, 0)).toBeNull();
  });

  it('still reports a wrong format first', () => {
    expect(amountError('abc', false, 2)).toBe('Введіть число, наприклад 810,74.');
  });
});
