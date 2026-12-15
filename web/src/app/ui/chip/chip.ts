import { booleanAttribute, Component, computed, input } from '@angular/core';

export type ChipTone = 'accent' | 'warn' | 'pos' | 'neg' | 'neutral';

const tones: Record<ChipTone, string> = {
  accent: 'background: var(--accent-soft); color: var(--accent-2)',
  warn: 'background: var(--warn-soft); color: var(--warn)',
  pos: 'background: var(--pos-soft); color: var(--pos)',
  neg: 'background: var(--neg-soft); color: var(--neg)',
  neutral: 'background: var(--surface-hi); color: var(--text-2)',
};

/** Monogram or icon of an entity: account, category, asset, wallet. */
@Component({
  selector: 'ws-chip',
  template: '<ng-content />',
  host: {
    class: 'chip',
    '[class.chip-sm]': 'size() === "sm"',
    '[class.chip-lg]': 'size() === "lg"',
    '[class.chip-asset]': 'asset()',
    '[style]': 'style()',
  },
})
export class Chip {
  readonly tone = input<ChipTone>('neutral');
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly asset = input(false, { transform: booleanAttribute });

  protected readonly style = computed(() => tones[this.tone()]);
}
