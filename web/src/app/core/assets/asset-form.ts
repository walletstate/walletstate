import type { WritableSignal } from '@angular/core';
import {
  type FieldTree,
  applyEach,
  disabled,
  form,
  maxLength,
  pattern,
  required,
  validate,
} from '@angular/forms/signals';

import type { AssetData, AssetType, AssetUpdate, AssetView } from '../../api/generated';
import { ruleText } from '../errors/rule-text';

export const MaxIdentifiers = 10;

export interface IdentifierRow {
  key: string;
  value: string;
}

/** The asset dialog's model: the request's fields, with the scale as typed and identifiers as rows. */
export interface AssetFormModel {
  type: AssetType;
  ticker: string;
  name: string;
  symbol: string;
  scale: string;
  icon: string | null;
  identifiers: IdentifierRow[];
}

export function assetModel(asset?: AssetView): AssetFormModel {
  return {
    type: asset?.type ?? 'Fiat',
    ticker: asset?.ticker ?? '',
    name: asset?.name ?? '',
    symbol: asset?.symbol ?? '',
    scale: asset?.scale == null ? '' : String(asset.scale),
    icon: asset?.icon ?? null,
    identifiers: Object.entries(asset?.identifiers ?? {}).map(([key, value]) => ({ key, value })),
  };
}

const blank = (row: IdentifierRow) => row.key.trim() === '' && row.value.trim() === '';

/** Rows with something typed; the server's `identifiers[i]` paths count these, in this order. */
export function filledRows(rows: readonly IdentifierRow[]): IdentifierRow[] {
  return rows.filter((r) => !blank(r));
}

export function assetData(model: AssetFormModel): AssetData {
  const scale = model.scale.trim();
  return {
    type: model.type,
    ticker: model.ticker.trim(),
    name: model.name.trim(),
    symbol: model.symbol.trim() || null,
    scale: scale === '' ? null : Number(scale),
    ...(model.icon ? { icon: model.icon } : {}),
    identifiers: filledRows(model.identifiers).map((r) => ({
      key: r.key.trim(),
      value: r.value.trim(),
    })),
  };
}

/** The asset as it is, with only its active flag changed: archiving and restoring. */
export function assetUpdate(asset: AssetView, isActive: boolean): AssetUpdate {
  const { type, ticker, name, symbol, scale, identifiers, icon } = asset;
  return {
    type,
    ticker,
    name,
    symbol,
    scale,
    ...(icon ? { icon } : {}),
    identifiers: Object.entries(identifiers).map(([key, value]) => ({ key, value })),
    isActive,
  };
}

const scaleError = $localize`:@@asset.scaleRange:From 0 to 18 decimal places.`;

/** The asset form with the checks the server also makes, so most mistakes are shown before sending. */
export function assetForm(
  model: WritableSignal<AssetFormModel>,
  options: { typeLocked?: boolean } = {},
): FieldTree<AssetFormModel> {
  return form(model, (p) => {
    if (options.typeLocked) disabled(p.type);
    required(p.ticker, { message: $localize`:@@asset.tickerRequired:Enter the ticker.` });
    maxLength(p.ticker, 20, { message: ruleText({ kind: 'maxLength', maxLength: 20 }) });
    pattern(p.ticker, /^\S+$/, { message: ruleText({ kind: 'pattern', format: 'ticker' }) });
    required(p.name, { message: $localize`:@@asset.nameRequired:Enter the name.` });
    maxLength(p.name, 64, { message: ruleText({ kind: 'maxLength', maxLength: 64 }) });
    maxLength(p.symbol, 8, { message: ruleText({ kind: 'maxLength', maxLength: 8 }) });
    validate(p.scale, ({ value }) => {
      const text = value().trim();
      if (text === '') return null;
      const n = Number(text);
      return /^\d+$/.test(text) && n >= 0 && n <= 18
        ? null
        : { kind: 'scale', message: scaleError };
    });
    applyEach(p.identifiers, (row) => {
      validate(row.key, ({ value, valueOf }) => {
        const key = value().trim();
        const other = valueOf(row.value).trim();
        if (key === '') {
          return other === ''
            ? null
            : {
                kind: 'required',
                message: $localize`:@@asset.identifierKeyRequired:Enter the identifier key.`,
              };
        }
        if (key.length > 32)
          return { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: 32 }) };
        if (!/^[a-z0-9_.-]+$/.test(key))
          return {
            kind: 'pattern',
            message: ruleText({ kind: 'pattern', format: 'identifierKey' }),
          };
        const same = valueOf(p.identifiers).filter((r) => r.key.trim() === key).length;
        return same > 1
          ? {
              kind: 'duplicate',
              message: $localize`:@@asset.identifierKeyTwice:This key is already used above or below.`,
            }
          : null;
      });
      validate(row.value, ({ value, valueOf }) => {
        const text = value().trim();
        if (text === '')
          return valueOf(row.key).trim() === ''
            ? null
            : {
                kind: 'required',
                message: $localize`:@@asset.identifierValueRequired:Enter the identifier value.`,
              };
        return text.length > 128
          ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: 128 }) }
          : null;
      });
    });
  });
}
