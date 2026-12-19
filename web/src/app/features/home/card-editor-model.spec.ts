import { editorModel, switchType } from './card-editor-model';
import { newFilter } from './cards/filter';

const known = new Set(['1']);
const isAccountFolder = (id: string) => known.has(id) || id === 'gone';

describe('switchType', () => {
  const income = {
    ...editorModel(null, 'IncomeExpenses'),
    filter: { ...newFilter, accounts: ['7', '404'], folders: ['1', 'gone', '9'] },
  };

  it('keeps the accounts and the folders of accounts of a filter, those that no longer exist included', () => {
    const balances = switchType(income, 'Balances', isAccountFolder);
    expect(balances.accounts).toEqual(['7', '404']);
    expect(balances.folders).toEqual(['1', 'gone']);
  });

  it('brings them back into the filter and keeps its folders of other kinds', () => {
    const balances = switchType(income, 'Balances', isAccountFolder);
    const back = switchType(balances, 'TopCategories', isAccountFolder);
    expect(back.filter.accounts).toEqual(['7', '404']);
    expect(back.filter.folders).toEqual(['9', '1', 'gone']);
  });

  it('keeps the whole filter between two types with one', () => {
    expect(switchType(income, 'TopCategories', isAccountFolder).filter).toBe(income.filter);
  });
});
