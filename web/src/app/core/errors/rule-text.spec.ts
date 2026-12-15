import { ruleText } from './rule-text';

describe('ruleText', () => {
  it('names the other field in the rules over two fields', () => {
    expect(ruleText({ kind: 'conflicts', field: 'period' })).toBe('Не можна разом із «period».');
    expect(ruleText({ kind: 'notBefore', field: 'from' })).toBe('Не раніше за «from».');
  });
});
