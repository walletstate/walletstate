import type { Frequency } from '../../api/generated';

export interface FrequencyOption {
  readonly value: Frequency;
  readonly label: string;
  /** Months between payments; 0 when they follow no schedule. */
  readonly months: number;
}

/** The payment frequencies in the order they are offered. */
export const frequencies: readonly FrequencyOption[] = [
  { value: 'Monthly', label: $localize`:@@frequency.Monthly:Monthly`, months: 1 },
  { value: 'Quarterly', label: $localize`:@@frequency.Quarterly:Quarterly`, months: 3 },
  { value: 'SemiAnnual', label: $localize`:@@frequency.SemiAnnual:Twice a year`, months: 6 },
  { value: 'Annual', label: $localize`:@@frequency.Annual:Yearly`, months: 12 },
  { value: 'Irregular', label: $localize`:@@frequency.Irregular:Irregular`, months: 0 },
];

export function frequencyText(value: Frequency): string {
  return frequencies.find((f) => f.value === value)?.label ?? value;
}
