import type { WritableSignal } from '@angular/core';
import { type FieldTree, form, maxLength, required, validate } from '@angular/forms/signals';

import type {
  DedupBody,
  MapperId,
  MapperView,
  NewSourceBody,
  SourceBody,
  SourceView,
} from '../../api/generated';
import { ruleText } from '../../core/errors/rule-text';
import type { DedupKind } from './source-text';

export const MaxName = 64;
export const MinKeyFields = 2;
export const MaxKeyFields = 5;

export type CommitModeId = 'Auto' | 'Review';

export interface SourceModel {
  name: string;
  /** The mapper's id, or empty. */
  mapper: string;
  dedupKind: DedupKind;
  dedupField: string;
  dedupFields: string[];
  commitMode: CommitModeId;
  isActive: boolean;
}

/** A new source: the row hash is the key that needs no field, and the review is the careful mode. */
export const blankSource = (mapper = ''): SourceModel => ({
  name: '',
  mapper,
  dedupKind: 'RowHash',
  dedupField: '',
  dedupFields: [],
  commitMode: 'Review',
  isActive: true,
});

export function sourceModel(view: SourceView): SourceModel {
  const d = view.dedup;
  return {
    name: view.name,
    mapper: view.mapper,
    dedupKind: d.kind,
    dedupField: d.kind === 'Field' ? d.field : '',
    dedupFields: d.kind === 'Fields' ? [...d.fields] : [],
    commitMode: view.commitMode,
    isActive: view.isActive,
  };
}

/** Every field of the mapper, in the mapper's order: the choice for a key of several fields. */
export const allFields = (mapper: MapperView | undefined): string[] =>
  (mapper?.extract.fields ?? []).map((f) => f.name);

/** The mapper's fields a single-field key can use: texts and numbers, in the mapper's order. */
export function keyFields(mapper: MapperView | undefined): string[] {
  return (mapper?.extract.fields ?? [])
    .filter((f) => f.type === 'Text' || f.type === 'Number')
    .map((f) => f.name);
}

const dedupBody = (m: SourceModel): DedupBody => {
  switch (m.dedupKind) {
    case 'Field':
      return { kind: 'Field', field: m.dedupField };
    case 'Fields':
      return { kind: 'Fields', fields: [...m.dedupFields] };
    case 'RowHash':
      return { kind: 'RowHash' };
    case 'PayloadHash':
      return { kind: 'PayloadHash' };
  }
};

export function sourceBody(m: SourceModel): SourceBody {
  return {
    name: m.name.trim(),
    mapper: m.mapper as MapperId,
    dedup: dedupBody(m),
    commitMode: m.commitMode,
    isActive: m.isActive,
  };
}

export const newSourceBody = (m: SourceModel): NewSourceBody => ({
  kind: 'Webhook',
  ...sourceBody(m),
});

/** The source form with the checks the server also makes. */
export function sourceForm(model: WritableSignal<SourceModel>): FieldTree<SourceModel> {
  return form(model, (p) => {
    required(p.name, { message: $localize`:@@source.nameRequired:Enter the name.` });
    maxLength(p.name, MaxName, { message: ruleText({ kind: 'maxLength', maxLength: MaxName }) });
    required(p.mapper, { message: $localize`:@@source.mapperRequired:Choose a mapper.` });
    validate(p.dedupField, ({ value, valueOf }) =>
      valueOf(p.dedupKind) === 'Field' && value() === ''
        ? { kind: 'required', message: $localize`:@@source.fieldRequired:Choose a field.` }
        : null,
    );
    validate(p.dedupFields, ({ value, valueOf }) =>
      valueOf(p.dedupKind) === 'Fields' &&
      (value().length < MinKeyFields || value().length > MaxKeyFields)
        ? {
            kind: 'size',
            message: $localize`:@@source.fieldsRange:Choose from ${MinKeyFields}:min: to ${MaxKeyFields}:max: fields.`,
          }
        : null,
    );
  });
}
