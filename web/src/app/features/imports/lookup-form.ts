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
  LookupBody,
  LookupEntryBody,
  LookupTarget,
  LookupUpdateBody,
  LookupView,
  Matcher,
  TargetId,
} from '../../api/generated';
import { ruleText } from '../../core/errors/rule-text';

export type MatcherKind = 'Exact' | 'Keyword' | 'Range';

export const MaxEntries = 500;
export const MaxText = 128;

export interface LookupEntryModel {
  kind: MatcherKind;
  /** `Exact` and `Keyword`. */
  text: string;
  /** `Range`, as typed. */
  from: string;
  to: string;
  target: string;
}

export interface LookupModel {
  name: string;
  target: LookupTarget;
  entries: LookupEntryModel[];
  /** The default target, or empty. */
  default: string;
}

export const blankEntry = (): LookupEntryModel => ({
  kind: 'Exact',
  text: '',
  from: '',
  to: '',
  target: '',
});

export const blankLookup = (target: LookupTarget = 'Account'): LookupModel => ({
  name: '',
  target,
  entries: [],
  default: '',
});

export function lookupModel(view: LookupView): LookupModel {
  return {
    name: view.name,
    target: view.target,
    default: view.default ?? '',
    entries: view.entries.map((e) => entryModel(e.match, e.target)),
  };
}

function entryModel(match: Matcher, target: string): LookupEntryModel {
  return match.kind === 'Range'
    ? { ...blankEntry(), kind: 'Range', from: match.from, to: match.to, target }
    : { ...blankEntry(), kind: match.kind, text: match.text, target };
}

const entryBody = (e: LookupEntryModel): LookupEntryBody => ({
  match:
    e.kind === 'Range'
      ? { kind: 'Range', from: e.from.trim(), to: e.to.trim() }
      : { kind: e.kind, text: e.text.trim() },
  target: e.target as TargetId,
});

export function lookupBody(m: LookupModel): LookupBody {
  return {
    name: m.name.trim(),
    target: m.target,
    entries: m.entries.map(entryBody),
    default: (m.default || null) as TargetId | null,
  };
}

export function lookupUpdateBody(m: LookupModel): LookupUpdateBody {
  const { name, entries, default: fallback } = lookupBody(m);
  return { name, entries, default: fallback };
}

/** A range's bound: digits with an optional sign and a dot, like the server reads them. */
const decimal = /^[+-]?\d+(\.\d+)?$/;

/** Moves the entry at `index` one place up (`-1`) or down (`1`); the first match wins, so the order is the meaning. */
export function moved(
  entries: readonly LookupEntryModel[],
  index: number,
  step: -1 | 1,
): LookupEntryModel[] {
  const list = [...entries];
  const a = list[index];
  const b = list[index + step];
  if (!a || !b) return list;
  list[index] = b;
  list[index + step] = a;
  return list;
}

/** The lookup form with the checks the server also makes, so most mistakes are shown before sending. */
export function lookupForm(model: WritableSignal<LookupModel>): FieldTree<LookupModel> {
  return form(model, (p) => {
    required(p.name, { message: $localize`:@@lookup.nameRequired:Enter the name.` });
    maxLength(p.name, 64, { message: ruleText({ kind: 'maxLength', maxLength: 64 }) });
    validate(p.entries, ({ value }) =>
      value().length > MaxEntries
        ? {
            kind: 'maxLength',
            message: $localize`:@@lookup.entriesMax:At most ${MaxEntries}:max: records.`,
          }
        : null,
    );
    applyEach(p.entries, (e) => {
      validate(e.text, ({ value, valueOf }) => {
        if (valueOf(e.kind) === 'Range') return null;
        const text = value().trim();
        if (text === '')
          return { kind: 'required', message: $localize`:@@lookup.valueRequired:Enter the value.` };
        return text.length > MaxText
          ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxText }) }
          : null;
      });
      validate(e.from, ({ value, valueOf }) => {
        if (valueOf(e.kind) !== 'Range') return null;
        const text = value().trim();
        return decimal.test(text)
          ? null
          : { kind: 'number', message: $localize`:@@lookup.notNumber:Enter a number.` };
      });
      validate(e.to, ({ value, valueOf }) => {
        if (valueOf(e.kind) !== 'Range') return null;
        const text = value().trim();
        if (!decimal.test(text))
          return { kind: 'number', message: $localize`:@@lookup.notNumber:Enter a number.` };
        const from = valueOf(e.from).trim();
        return decimal.test(from) && Number(from) > Number(text)
          ? {
              kind: 'notBefore',
              message: $localize`:@@lookup.rangeOrder:The upper bound must not be below the lower one.`,
            }
          : null;
      });
      validate(e.target, ({ value }) =>
        value() === ''
          ? { kind: 'required', message: $localize`:@@lookup.targetRequired:Choose a target.` }
          : null,
      );
    });
  });
}
