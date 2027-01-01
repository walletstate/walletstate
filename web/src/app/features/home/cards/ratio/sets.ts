import type { CardSide, RatioShow } from '../../../../api/generated';

export type RatioSetName = 'spending' | 'coverage';

/** A ready start of a ratio card: it fills both sums and names the card; nothing of it is stored. */
export interface RatioSet {
  readonly set: RatioSetName;
  readonly name: string;
  readonly summary: string;
  readonly partShow: RatioShow;
  readonly partName: string;
  readonly wholeShow: CardSide;
  readonly withoutOwn: boolean;
}

const spending: RatioSet = {
  set: 'spending',
  name: $localize`:@@dash.ratio.set.spending:Expenses of income`,
  summary: $localize`:@@dash.ratio.set.spendingText:What part of the income is spent`,
  partShow: 'Expenses',
  partName: '',
  wholeShow: 'Income',
  withoutOwn: false,
};

const coverage: RatioSet = {
  set: 'coverage',
  name: $localize`:@@dash.ratio.set.coverage:Expenses covered by income`,
  summary: $localize`:@@dash.ratio.set.coverageText:What part of the expenses the net income of subjects covers`,
  partShow: 'Result',
  partName: $localize`:@@dash.ratio.netIncome:Net income`,
  wholeShow: 'Expenses',
  withoutOwn: true,
};

export const ratioSets: readonly RatioSet[] = [spending, coverage];

/** A title a set gave, or none: one the member did not write. */
export const isSetTitle = (title: string): boolean =>
  title.trim() === '' || ratioSets.some((s) => s.name === title.trim());

/** The title a ratio of these sums is given: the coverage's for a result, else the other. */
export const setTitle = (partShow: RatioShow): string =>
  (partShow === 'Result' ? coverage : spending).name;
