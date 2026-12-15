import type { WritableSignal } from '@angular/core';
import {
  type FieldTree,
  applyEach,
  form,
  maxLength,
  required,
  validate,
} from '@angular/forms/signals';

import type {
  AccountId,
  AssetId,
  Delimiter,
  FieldType,
  LookupId,
  MapperBody,
  MapperFormat,
  MapperView,
} from '../../api/generated';
import { ruleText } from '../../core/errors/rule-text';

export const MaxFields = 30;
export const MaxFees = 3;
export const MaxTags = 10;
export const MaxCounterpartFields = 5;

export type AccountMode = 'lookup' | 'fixed';
export type AssetMode = 'none' | 'lookup' | 'fixed';

export interface FieldModel {
  name: string;
  source: string;
  type: FieldType;
  decimalComma: boolean;
  /** Decimal places the integer is divided by, as typed. */
  scale: string;
  negate: boolean;
  /** `EpochSeconds`, `EpochMillis`, `Iso` or a pattern. */
  format: string;
}

export interface FeeModel {
  field: string;
  category: string;
}

export interface TagModel {
  key: string;
  field: string;
}

/** The mapper as the form edits it: texts as typed, fields and lookups by id or name. */
export interface MapperModel {
  name: string;
  format: MapperFormat;
  itemsPath: string;
  delimiter: Delimiter;
  header: boolean;
  skipRows: string;
  fields: FieldModel[];
  accountMode: AccountMode;
  accountLookup: string;
  accountField: string;
  accountFixed: string;
  amount: string;
  assetMode: AssetMode;
  assetLookup: string;
  assetField: string;
  assetFixed: string;
  datetime: string;
  description: string;
  counterpartLookup: string;
  counterpartFields: string[];
  fees: FeeModel[];
  tags: TagModel[];
}

export const blankField = (type: FieldType = 'Text'): FieldModel => ({
  name: '',
  source: '',
  type,
  decimalComma: false,
  scale: '0',
  negate: false,
  format: type === 'DateTime' ? 'Iso' : '',
});

export const blankMapper = (): MapperModel => ({
  name: '',
  format: 'Json',
  itemsPath: '',
  delimiter: 'Comma',
  header: true,
  skipRows: '0',
  fields: [blankField()],
  accountMode: 'lookup',
  accountLookup: '',
  accountField: '',
  accountFixed: '',
  amount: '',
  assetMode: 'none',
  assetLookup: '',
  assetField: '',
  assetFixed: '',
  datetime: '',
  description: '',
  counterpartLookup: '',
  counterpartFields: [],
  fees: [],
  tags: [],
});

export function mapperModel(view: MapperView): MapperModel {
  const { extract: e, bindings: b } = view;
  return {
    name: view.name,
    format: view.format,
    itemsPath: e.itemsPath ?? '',
    delimiter: e.delimiter ?? 'Comma',
    header: e.header ?? true,
    skipRows: String(e.skipRows ?? 0),
    fields: e.fields.map((f) => ({
      name: f.name,
      source: f.source,
      type: f.type,
      decimalComma: f.transform.decimalComma,
      scale: String(f.transform.scale),
      negate: f.transform.negate,
      format: f.transform.format ?? '',
    })),
    accountMode: b.account.fixed ? 'fixed' : 'lookup',
    accountLookup: b.account.lookup ?? '',
    accountField: b.account.field ?? '',
    accountFixed: b.account.fixed ?? '',
    amount: b.amount,
    assetMode: !b.asset ? 'none' : b.asset.fixed ? 'fixed' : 'lookup',
    assetLookup: b.asset?.lookup ?? '',
    assetField: b.asset?.field ?? '',
    assetFixed: b.asset?.fixed ?? '',
    datetime: b.datetime,
    description: b.description ?? '',
    counterpartLookup: b.counterpart?.lookup ?? '',
    counterpartFields: [...(b.counterpart?.fields ?? [])],
    fees: b.fees.map((f) => ({ field: f.field, category: f.category })),
    tags: b.tags.map((t) => ({ key: t.key, field: t.field })),
  };
}

const orNull = <T extends string>(text: string): T | null =>
  text.trim() === '' ? null : (text as T);

/** The request body of the model, whatever its state: the server (or the preview) says what is still missing. */
export function mapperBody(m: MapperModel): MapperBody {
  const json = m.format === 'Json';
  const skip = Number.parseInt(m.skipRows, 10);
  return {
    name: m.name.trim(),
    format: m.format,
    extract: {
      itemsPath: json ? m.itemsPath.trim() : null,
      delimiter: json ? null : m.delimiter,
      header: json ? null : m.header,
      skipRows: json ? null : Number.isNaN(skip) ? 0 : skip,
      fields: m.fields.map((f) => {
        const scale = Number.parseInt(f.scale, 10);
        return {
          name: f.name.trim(),
          source: f.source.trim(),
          type: f.type,
          transform: {
            decimalComma: f.type === 'Number' && f.decimalComma,
            scale: f.type === 'Number' && !Number.isNaN(scale) ? scale : 0,
            negate: f.type === 'Number' && f.negate,
            format: f.type === 'DateTime' ? f.format.trim() : null,
          },
        };
      }),
    },
    bindings: {
      account:
        m.accountMode === 'fixed'
          ? { fixed: orNull<AccountId>(m.accountFixed) }
          : { lookup: orNull<LookupId>(m.accountLookup), field: orNull(m.accountField) },
      amount: m.amount,
      asset:
        m.assetMode === 'none'
          ? null
          : m.assetMode === 'fixed'
            ? { fixed: orNull<AssetId>(m.assetFixed) }
            : { lookup: orNull<LookupId>(m.assetLookup), field: orNull(m.assetField) },
      datetime: m.datetime,
      description: orNull(m.description),
      counterpart: m.counterpartLookup
        ? { lookup: m.counterpartLookup as LookupId, fields: m.counterpartFields }
        : null,
      fees: m.fees.map((f) => ({ field: f.field, category: f.category as AccountId })),
      tags: m.tags.map((t) => ({ key: t.key.trim(), field: t.field })),
    },
  };
}

/** The names of the fields that have one, of the given types (any when none are given), in order. */
export function fieldNames(m: MapperModel, ...types: FieldType[]): string[] {
  return m.fields
    .filter((f) => f.name.trim() !== '' && (types.length === 0 || types.includes(f.type)))
    .map((f) => f.name.trim());
}

const refs = (m: MapperModel, change: (name: string) => string): MapperModel => ({
  ...m,
  accountField: change(m.accountField),
  amount: change(m.amount),
  assetField: change(m.assetField),
  datetime: change(m.datetime),
  description: change(m.description),
  counterpartFields: m.counterpartFields.map(change).filter((n) => n !== ''),
  fees: m.fees.map((f) => ({ ...f, field: change(f.field) })),
  tags: m.tags.map((t) => ({ ...t, field: change(t.field) })),
});

/** The model with every reference to the field `from` pointing to `to` (an empty `to` drops it). */
export function renamedField(m: MapperModel, from: string, to: string): MapperModel {
  return from === '' ? m : refs(m, (name) => (name === from ? to : name));
}

/** The one field whose name changed between two lists of names, when exactly one did. */
export function renamedBetween(
  before: readonly string[],
  after: readonly string[],
): { from: string; to: string } | null {
  if (before.length !== after.length) return null;
  const changed = before.flatMap((from, i) =>
    from !== after[i] ? [{ from, to: after[i] ?? '' }] : [],
  );
  return changed.length === 1 ? (changed[0] ?? null) : null;
}

const namePattern = /^[a-z][a-zA-Z0-9_]{0,31}$/;

/** The mapper form with the checks the server also makes, so most mistakes are shown before saving. */
export function mapperForm(model: WritableSignal<MapperModel>): FieldTree<MapperModel> {
  const needed = $localize`:@@mapper.chooseField:Choose a field.`;
  const blank = (v: string, message: string) =>
    v.trim() === '' ? { kind: 'required', message } : null;
  return form(model, (p) => {
    required(p.name, { message: $localize`:@@mapper.nameRequired:Enter the name.` });
    maxLength(p.name, 64, { message: ruleText({ kind: 'maxLength', maxLength: 64 }) });
    validate(p.skipRows, ({ value, valueOf }) => {
      if (valueOf(p.format) !== 'Csv') return null;
      const n = Number(value());
      return Number.isInteger(n) && n >= 0 && n <= 20
        ? null
        : { kind: 'range', message: $localize`:@@mapper.skipRange:From 0 to 20 rows.` };
    });
    validate(p.fields, ({ value }) =>
      value().length === 0
        ? { kind: 'required', message: $localize`:@@mapper.fieldsRequired:Add at least one field.` }
        : value().length > MaxFields
          ? {
              kind: 'maxLength',
              message: $localize`:@@mapper.fieldsMax:At most ${MaxFields}:max: fields.`,
            }
          : null,
    );
    applyEach(p.fields, (f) => {
      validate(f.name, ({ value, valueOf }) => {
        const name = value().trim();
        if (name === '')
          return {
            kind: 'required',
            message: $localize`:@@mapper.fieldNameRequired:Enter the name.`,
          };
        if (!namePattern.test(name))
          return {
            kind: 'pattern',
            message: $localize`:@@mapper.fieldNamePattern:Latin letters and digits, starting with a lowercase letter.`,
          };
        return valueOf(p.fields).filter((x) => x.name.trim() === name).length > 1
          ? {
              kind: 'unique',
              message: $localize`:@@mapper.fieldNameTwice:This name is already used by another field.`,
            }
          : null;
      });
      validate(f.source, ({ value, valueOf }) => {
        const text = value().trim();
        if (text === '')
          return {
            kind: 'required',
            message: $localize`:@@mapper.sourceRequired:Enter where to take it from.`,
          };
        return valueOf(p.format) === 'Csv' &&
          !valueOf(p.header) &&
          !(/^\d+$/.test(text) && Number(text) >= 1)
          ? {
              kind: 'pattern',
              message: $localize`:@@mapper.sourceColumn:Without column names, use the column number: 1 or more.`,
            }
          : null;
      });
      validate(f.scale, ({ value, valueOf }) => {
        if (valueOf(f.type) !== 'Number') return null;
        const n = Number(value());
        return Number.isInteger(n) && n >= 0 && n <= 18
          ? null
          : {
              kind: 'range',
              message: $localize`:@@mapper.scaleRange:From 0 to 18 decimal places.`,
            };
      });
      validate(f.format, ({ value, valueOf }) =>
        valueOf(f.type) === 'DateTime'
          ? blank(value(), $localize`:@@mapper.formatRequired:Enter the format or pick one.`)
          : null,
      );
    });
    validate(p.accountLookup, ({ value, valueOf }) =>
      valueOf(p.accountMode) === 'lookup'
        ? blank(value(), $localize`:@@mapper.chooseLookup:Choose a lookup.`)
        : null,
    );
    validate(p.accountField, ({ value, valueOf }) =>
      valueOf(p.accountMode) === 'lookup' ? blank(value(), needed) : null,
    );
    validate(p.accountFixed, ({ value, valueOf }) =>
      valueOf(p.accountMode) === 'fixed'
        ? blank(value(), $localize`:@@mapper.chooseAccount:Choose an account.`)
        : null,
    );
    validate(p.assetLookup, ({ value, valueOf }) =>
      valueOf(p.assetMode) === 'lookup'
        ? blank(value(), $localize`:@@mapper.chooseLookup:Choose a lookup.`)
        : null,
    );
    validate(p.assetField, ({ value, valueOf }) =>
      valueOf(p.assetMode) === 'lookup' ? blank(value(), needed) : null,
    );
    validate(p.assetFixed, ({ value, valueOf }) =>
      valueOf(p.assetMode) === 'fixed'
        ? blank(value(), $localize`:@@mapper.chooseAsset:Choose an asset.`)
        : null,
    );
    validate(p.amount, ({ value }) => blank(value(), needed));
    validate(p.datetime, ({ value }) => blank(value(), needed));
    validate(p.counterpartFields, ({ value, valueOf }) =>
      valueOf(p.counterpartLookup) !== '' && value().length === 0
        ? {
            kind: 'required',
            message: $localize`:@@mapper.counterpartFields:Add at least one field.`,
          }
        : null,
    );
    applyEach(p.fees, (fee) => {
      validate(fee.field, ({ value }) => blank(value(), needed));
      validate(fee.category, ({ value }) =>
        blank(value(), $localize`:@@mapper.chooseCategory:Choose an expense category.`),
      );
    });
    applyEach(p.tags, (tag) => {
      validate(tag.key, ({ value, valueOf }) => {
        const key = value().trim();
        if (key === '')
          return {
            kind: 'required',
            message: $localize`:@@mapper.tagKeyRequired:Enter the tag key.`,
          };
        if (key.length > 50)
          return { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: 50 }) };
        return valueOf(p.tags).filter((t) => t.key.trim() === key).length > 1
          ? { kind: 'unique', message: ruleText({ kind: 'unique' }) }
          : null;
      });
      validate(tag.field, ({ value }) => blank(value(), needed));
    });
  });
}
