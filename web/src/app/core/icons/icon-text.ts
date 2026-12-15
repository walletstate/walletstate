import type { IconPurpose, IconView } from '../../api/generated';

/** The purposes in the order the pickers and the admin page offer them. */
export const iconPurposes: readonly IconPurpose[] = [
  'Accounts',
  'Categories',
  'Assets',
  'Subjects',
];

export function purposeLabel(purpose: IconPurpose): string {
  switch (purpose) {
    case 'Accounts':
      return $localize`:@@icons.purpose.Accounts:Accounts`;
    case 'Categories':
      return $localize`:@@icons.purpose.Categories:Categories`;
    case 'Assets':
      return $localize`:@@icons.purpose.Assets:Assets`;
    case 'Subjects':
      return $localize`:@@icons.purpose.Subjects:Subjects`;
  }
}

/** The heading of the group of icons made for the purpose. */
export function purposeGroupLabel(purpose: IconPurpose): string {
  switch (purpose) {
    case 'Accounts':
      return $localize`:@@icons.group.Accounts:For accounts`;
    case 'Categories':
      return $localize`:@@icons.group.Categories:For categories`;
    case 'Assets':
      return $localize`:@@icons.group.Assets:For assets`;
    case 'Subjects':
      return $localize`:@@icons.group.Subjects:For subjects`;
  }
}

/** Tooltip and accessible name of an icon: its first keyword, or «Icon» without keywords. */
export function iconName(icon: Pick<IconView, 'keywords'>): string {
  return icon.keywords[0] ?? $localize`:@@icons.name:Icon`;
}

const lower = (text: string): string => text.toLocaleLowerCase('uk-UA');

/** An icon matches when one of its keywords contains the typed text, ignoring case; empty text matches all. */
export function matchesSearch(icon: Pick<IconView, 'keywords'>, text: string): boolean {
  const needle = lower(text.trim());
  return needle === '' || icon.keywords.some((k) => lower(k).includes(needle));
}

export interface IconGroups {
  /** The icons made for the purpose, in the library's order. */
  readonly matching: readonly IconView[];
  /** The rest. */
  readonly others: readonly IconView[];
}

/** The icons that match the search, split by the purpose of the form. */
export function groupIcons(
  icons: readonly IconView[],
  purpose: IconPurpose,
  search: string,
): IconGroups {
  const found = icons.filter((i) => matchesSearch(i, search));
  return {
    matching: found.filter((i) => i.purposes.includes(purpose)),
    others: found.filter((i) => !i.purposes.includes(purpose)),
  };
}

export const iconTypes: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/svg+xml',
];

/** The largest picture the server accepts, in bytes. */
export const maxIconBytes = 102_400;

const typesByExtension: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};

/** The file's type, from its extension when the browser reports none (some do for `.avif` and `.svg`). */
export function iconType(file: Pick<File, 'type' | 'name'>): string {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return typesByExtension[ext] ?? '';
}

/** Whether the file may be sent: one of the five types, 1 byte to 100 KB. */
export function fitsIcon(file: Pick<File, 'type' | 'name' | 'size'>): boolean {
  return iconTypes.includes(iconType(file)) && file.size >= 1 && file.size <= maxIconBytes;
}

/** «PNG · 12 KB» for the upload step. */
export function fileSummary(file: Pick<File, 'type' | 'name' | 'size'>): string {
  const type = iconType(file);
  const kind = type === 'image/svg+xml' ? 'SVG' : type.replace('image/', '').toUpperCase();
  const kb = Math.max(1, Math.round(file.size / 1024));
  return $localize`:@@icons.fileSummary:${kind}:type: · ${kb}:size: KB`;
}

export const badFileText = (): string =>
  $localize`:@@icons.badFile:The file does not fit: PNG, JPEG, WebP, AVIF or SVG up to 100 KB.`;

/** The most keywords an icon has, and the longest keyword. */
export const maxKeywords = 20;
export const maxKeywordLength = 32;

export const badKeywordsText = (): string =>
  $localize`:@@icons.badKeywords:Keywords: up to 20, each up to 32 characters, no repeats.`;
