import { shownAmount, shownSign } from './shown-sign';

describe('shown sign', () => {
  it('flips income only', () => {
    expect(shownSign('Income')).toBe(-1);
    for (const type of ['Asset', 'Liability', 'Equity', 'Expense'] as const)
      expect(shownSign(type)).toBe(1);
  });

  it('negates by string, keeping every digit', () => {
    expect(shownAmount('Income', '-412000.25')).toBe('412000.25');
    expect(shownAmount('Income', '1250.000000000000000001')).toBe('-1250.000000000000000001');
    expect(shownAmount('Income', '0')).toBe('0');
    expect(shownAmount('Asset', '-6218.35')).toBe('-6218.35');
  });
});
