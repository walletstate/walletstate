// Generated from the server's endpoint declarations by WebClientGen. Do not edit.

export type ProbeId = string & { readonly __brand: 'ProbeId' };

export type UserId = string & { readonly __brand: 'UserId' };

export interface Probe {
  readonly id: ProbeId;
  readonly name: string;
}

export interface ProbeNotFound {
  readonly id: ProbeId;
}

export type ProbeLocked = Record<string, never>;

export interface ProbeOwnedByOther {
  readonly owner: UserId;
}

export interface CreateProbe {
  readonly name: string;
}

export interface ProbePage {
  readonly items: readonly ProbeItem[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface ProbeItem {
  readonly id: ProbeId;
  readonly code: string;
  readonly kind: ProbeKind;
  readonly tags: readonly Tag[];
  readonly owner?: UserId | null;
}

export type ProbeKind =
  | 'Small'
  | 'Large';

export interface Tag {
  readonly key: string;
  readonly value: string;
}

export interface ValidationFailed {
  readonly fields: readonly FieldViolation[];
}

export interface FieldViolation {
  readonly field: string;
  readonly rule: Rule;
}

export type Rule =
  | { readonly kind: 'required' }
  | ({ readonly kind: 'minLength' } & MinLength)
  | ({ readonly kind: 'maxLength' } & MaxLength)
  | ({ readonly kind: 'pattern' } & Pattern)
  | ({ readonly kind: 'min' } & Min)
  | ({ readonly kind: 'max' } & Max)
  | { readonly kind: 'unique' }
  | { readonly kind: 'positive' }
  | { readonly kind: 'negative' }
  | { readonly kind: 'nonZero' }
  | ({ readonly kind: 'oneOf' } & OneOf)
  | ({ readonly kind: 'matches' } & Matches)
  | ({ readonly kind: 'conflicts' } & Conflicts)
  | ({ readonly kind: 'notBefore' } & NotBefore);

export interface MinLength {
  readonly minLength: number;
}

export interface MaxLength {
  readonly maxLength: number;
}

export interface Pattern {
  readonly format: string;
}

export interface Min {
  readonly min: number;
}

export interface Max {
  readonly max: number;
}

export interface OneOf {
  readonly values: readonly string[];
}

export interface Matches {
  readonly field: string;
}

export interface Conflicts {
  readonly field: string;
}

export interface NotBefore {
  readonly field: string;
}

export interface LabelProbe {
  readonly code: string;
  readonly name: string;
  readonly tags: readonly TagInput[];
}

export interface TagInput {
  readonly key: string;
  readonly value: string;
}

export interface ProbeDetails {
  readonly id: ProbeId;
  readonly owner?: UserId | null;
  readonly tags: readonly string[];
  readonly counts: Readonly<Record<string, number>>;
  readonly color: ProbeColor;
  readonly shape: ProbeShape;
  readonly mark: ProbeMark;
  readonly created: string;
}

export type ProbeColor =
  | 'Red'
  | 'Green';

export type ProbeShape =
  | { readonly Circle: Circle }
  | { readonly Square: Square };

export interface Circle {
  readonly radius: number;
}

export interface Square {
  readonly side: number;
}

export type ProbeMark =
  | { readonly kind: 'Plain' }
  | ({ readonly kind: 'Labelled' } & Labelled);

export interface Labelled {
  readonly label: string;
}
