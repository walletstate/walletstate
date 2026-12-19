import {
  addAmounts,
  atLeastOne,
  checkAmount,
  multiplyAmounts,
  negateAmount,
  percentChange,
  percentOf,
  reciprocalAmount,
  roundAmount,
  sameAmount,
  signOf,
  sumAmounts,
  underOnePercent,
} from './decimal';

describe('decimal amounts', () => {
  it('multiplies exactly', () => {
    expect(multiplyAmounts('30', '1000')).toBe('30000');
    expect(multiplyAmounts('0.1', '0.2')).toBe('0.02');
    expect(multiplyAmounts('-2.5', '4')).toBe('-10');
    expect(multiplyAmounts('1000000000000.01', '3')).toBe('3000000000000.03');
  });

  it('adds and negates without floating-point error', () => {
    expect(addAmounts('0.1', '0.2')).toBe('0.3');
    expect(addAmounts('-810.74', '810.74')).toBe('0');
    expect(sumAmounts(['-100', '90', '10.00'])).toBe('0');
    expect(negateAmount('-2000.50')).toBe('2000.5');
    expect(addAmounts('0.000000000000000001', '1')).toBe('1.000000000000000001');
  });

  it('reads exponent notation and compares by value', () => {
    expect(addAmounts('1E+3', '1')).toBe('1001');
    expect(sameAmount('810.7', '810.70')).toBe(true);
    expect(signOf('-0.00')).toBe(0);
    expect(signOf('-1')).toBe(-1);
  });

  it('reads typed amounts with a decimal comma, spaces and a typographic minus', () => {
    expect(checkAmount('810,74')).toEqual({ ok: true, value: '810.74' });
    expect(checkAmount('91 800,00')).toEqual({ ok: true, value: '91800.00' });
    expect(checkAmount('007.5')).toEqual({ ok: true, value: '7.5' });
    expect(checkAmount('−100,00', true)).toEqual({ ok: true, value: '-100.00' });
    expect(checkAmount('+5', true)).toEqual({ ok: true, value: '5' });
  });

  it('names what is wrong with an amount', () => {
    expect(checkAmount('')).toEqual({ ok: false, problem: 'format' });
    expect(checkAmount('abc')).toEqual({ ok: false, problem: 'format' });
    expect(checkAmount('1,2,3')).toEqual({ ok: false, problem: 'format' });
    expect(checkAmount('0,00')).toEqual({ ok: false, problem: 'zero' });
    expect(checkAmount('-5')).toEqual({ ok: false, problem: 'negative' });
    expect(checkAmount('1,0000000000000000001')).toEqual({ ok: false, problem: 'scale' });
    expect(checkAmount('1'.repeat(39))).toEqual({ ok: false, problem: 'format' });
  });

  it('tells whether a price is at least one and inverts it without floats', () => {
    expect(atLeastOne('41.52')).toBe(true);
    expect(atLeastOne('1.000')).toBe(true);
    expect(atLeastOne('0.9999')).toBe(false);
    expect(reciprocalAmount('0.025')).toBe('40');
    expect(reciprocalAmount('0.00001')).toBe('100000');
    expect(reciprocalAmount('41.5')).toBe('0.02409639');
    expect(roundAmount('43.47826086956521739130434782608696')).toBe('43.47826087');
    expect(roundAmount('41.50')).toBe('41.5');
    expect(reciprocalAmount('3', 4)).toBe('0.3333');
  });

  it('measures a change in whole percent, half away from zero, without floats', () => {
    expect(percentChange('12630.50', '10610')).toBe(19);
    expect(percentChange('1500', '800')).toBe(88);
    expect(percentChange('1860', '2900')).toBe(-36);
    expect(percentChange('250', '1000')).toBe(-75);
    expect(percentChange('87.5', '100')).toBe(-13);
    expect(percentChange('0', '800')).toBe(-100);
    expect(percentChange('100.004', '100')).toBe(0);
    expect(percentChange('0.3', '0.1')).toBe(200);
  });

  it('has no change against a zero or negative base', () => {
    expect(percentChange('500', '0')).toBeNull();
    expect(percentChange('500', '0.00')).toBeNull();
    expect(percentChange('500', '-10')).toBeNull();
  });

  it('takes a share of a whole in percent, rounded half up, without floats', () => {
    expect(percentOf('5000', '10000')).toBe(50);
    expect(percentOf('1', '3')).toBe(33);
    expect(percentOf('2', '3')).toBe(67);
    expect(percentOf('0.5', '100')).toBe(1);
    expect(percentOf('36.5', '100')).toBe(37);
    expect(percentOf('1', '3', 1)).toBe(33.3);
    expect(percentOf('1', '0')).toBeNull();
  });

  it('tells a share below one percent exactly', () => {
    expect(underOnePercent('0.99', '100')).toBe(true);
    expect(underOnePercent('1', '100')).toBe(false);
    expect(underOnePercent('150', '16450')).toBe(true);
  });
});
