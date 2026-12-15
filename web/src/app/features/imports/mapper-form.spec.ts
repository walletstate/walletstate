import {
  blankField,
  blankMapper,
  fieldNames,
  mapperBody,
  renamedBetween,
  renamedField,
} from './mapper-form';

describe('mapper form model', () => {
  it('finds the one field that was renamed, and nothing for other changes', () => {
    expect(renamedBetween(['a', 'b'], ['a', 'bb'])).toEqual({ from: 'b', to: 'bb' });
    expect(renamedBetween(['a', 'b'], ['x', 'y'])).toBeNull();
    expect(renamedBetween(['a'], ['a', 'b'])).toBeNull();
    expect(renamedBetween(['a'], ['a'])).toBeNull();
  });

  it('carries every binding that names the field to the new name, or drops it', () => {
    const m = {
      ...blankMapper(),
      amount: 'amount',
      accountField: 'card',
      counterpartFields: ['mcc', 'description'],
      fees: [{ field: 'amount', category: '1' }],
      tags: [{ key: 'mcc', field: 'mcc' }],
    };
    const renamed = renamedField(m, 'amount', 'sum');
    expect(renamed.amount).toBe('sum');
    expect(renamed.fees[0]?.field).toBe('sum');
    expect(renamed.accountField).toBe('card');
    const dropped = renamedField(m, 'mcc', '');
    expect(dropped.counterpartFields).toEqual(['description']);
    expect(dropped.tags[0]?.field).toBe('');
    expect(renamedField(m, '', 'x')).toBe(m);
  });

  it('lists the named fields of the given types', () => {
    const m = {
      ...blankMapper(),
      fields: [
        { ...blankField('Number'), name: 'amount' },
        { ...blankField('Text'), name: 'id' },
        { ...blankField('Text'), name: '' },
      ],
    };
    expect(fieldNames(m, 'Number')).toEqual(['amount']);
    expect(fieldNames(m, 'Text', 'Number')).toEqual(['amount', 'id']);
    expect(fieldNames(m)).toEqual(['amount', 'id']);
  });

  it('builds the body for the format: a JSON mapper has no CSV options and a text field no transform', () => {
    const m = {
      ...blankMapper(),
      name: ' Mono ',
      itemsPath: ' data.items ',
      fields: [
        { ...blankField('Number'), name: 'amount', source: 'amount', scale: '2', negate: true },
        { ...blankField('Text'), name: 'id', source: 'id', negate: true, scale: '5' },
        { ...blankField('DateTime'), name: 'time', source: 'time', format: 'EpochSeconds' },
      ],
    };
    const body = mapperBody(m);
    expect(body.name).toBe('Mono');
    expect(body.extract).toMatchObject({
      itemsPath: 'data.items',
      delimiter: null,
      header: null,
      skipRows: null,
    });
    expect(body.extract.fields.map((f) => f.transform)).toEqual([
      { decimalComma: false, scale: 2, negate: true, format: null },
      { decimalComma: false, scale: 0, negate: false, format: null },
      { decimalComma: false, scale: 0, negate: false, format: 'EpochSeconds' },
    ]);
    const csv = mapperBody({ ...m, format: 'Csv', delimiter: 'Semicolon', skipRows: '1' });
    expect(csv.extract).toMatchObject({
      itemsPath: null,
      delimiter: 'Semicolon',
      header: true,
      skipRows: 1,
    });
  });

  it('sends one account source: a fixed account or a lookup over a field', () => {
    const lookup = {
      ...blankMapper(),
      accountLookup: '5',
      accountField: 'card',
      accountFixed: '9',
    };
    expect(mapperBody(lookup).bindings.account).toEqual({ lookup: '5', field: 'card' });
    expect(mapperBody({ ...lookup, accountMode: 'fixed' }).bindings.account).toEqual({
      fixed: '9',
    });
    expect(mapperBody(lookup).bindings.asset).toBeNull();
    expect(mapperBody({ ...lookup, assetMode: 'fixed', assetFixed: '980' }).bindings.asset).toEqual(
      { fixed: '980' },
    );
  });
});
