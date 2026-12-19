import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';

import type { Card, CardGrouping, CardSide, SubjectView } from '../../api/generated';
import { accountName } from '../../core/entries/entry-lookups';
import { ruleText } from '../../core/errors/rule-text';
import {
  type CheckGroup,
  type CheckLeaf,
  checkNodes,
  withoutEmptyFolders,
} from '../../core/ledger-filter/check-nodes';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { missingValues, withoutValue } from '../../core/ledger-filter/ledger-chips';
import type { LedgerFilter } from '../../core/ledger-filter/ledger-filter';
import { type CheckSelection, CheckTree } from '../../ui/ledger-filter/check-tree';
import { LedgerFilterPanel } from '../../ui/ledger-filter/ledger-filter';
import { Segmented } from '../../ui/segmented/segmented';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { CardData } from './card-data';
import {
  type EditorModel,
  cardOf,
  editorModel,
  hasFilter,
  requiresPeriod,
  switchType,
  withFilter,
} from './card-editor-model';
import { CardFrame } from './card-frame';
import { cardKinds, cardTypes } from './cards/card-kinds';
import {
  type CardType,
  MaxChosen,
  MaxCurrencies,
  MaxHeight,
  MaxLimit,
  MaxRows,
  MinLimit,
  PaymentDays,
  Widths,
} from './cards/card-model';

export const MaxTitleLength = 64;

/** `card` null adds a new one of `type`. */
export interface CardEditorData {
  readonly card: Card | null;
  readonly type: CardType;
}

/** Adds or sets up a card: its type, the settings of that type, title and size, beside a live preview (closes with the card). */
@Component({
  selector: 'ws-card-editor',
  imports: [
    ActiveFilters,
    Button,
    CardFrame,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CheckTree,
    DialogLayout,
    Field,
    FormField,
    Icon,
    Input,
    LedgerFilterPanel,
    Segmented,
    Select,
  ],
  templateUrl: './card-editor.html',
})
export class CardEditor {
  protected readonly ref = inject<DialogRef<Card>>(DialogRef);
  private readonly input = inject<CardEditorData>(DIALOG_DATA);
  protected readonly data = inject(CardData);
  private readonly original = this.input.card;

  protected readonly kinds = cardTypes.map((t) => cardKinds[t]);
  protected readonly widths = Widths;
  protected readonly heights = Array.from({ length: MaxHeight }, (_, i) => i + 1);
  protected readonly maxChosen = MaxChosen;
  protected readonly maxCurrencies = MaxCurrencies;
  protected readonly limits = Array.from(
    { length: MaxLimit - MinLimit + 1 },
    (_, i) => MinLimit + i,
  );
  protected readonly rowChoices = Array.from(
    { length: MaxRows - MinLimit + 1 },
    (_, i) => MinLimit + i,
  );
  protected readonly heading = this.input.card
    ? $localize`:@@dash.editHeading:Set up the card`
    : $localize`:@@dash.addHeading:New card`;

  protected readonly model = signal<EditorModel>(editorModel(this.input.card, this.input.type));
  protected readonly form = form(this.model, (p) => {
    validate(p.title, ({ value }) =>
      value().trim().length > MaxTitleLength
        ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxTitleLength }) }
        : null,
    );
  });

  /** The card as the controls describe it now, drawn full width as the preview. */
  protected readonly preview = computed<Card>(() => ({
    ...cardOf(this.model(), this.original),
    width: 12,
  }));

  protected readonly groups = computed<readonly CheckGroup[]>(() => {
    const leaves: CheckLeaf[] = this.data.lookups
      .accounts()
      .filter((a) => !a.role && a.type !== 'Income' && a.type !== 'Expense')
      .map((a) => ({
        id: a.id,
        label: accountName(a),
        folder: a.folder,
        idx: a.idx,
        retired: !a.isActive,
      }));
    return [{ label: null, nodes: checkNodes(this.data.tree(), leaves) }];
  });

  /** The wallet's assets a card can be valued in, in the wallet's order. */
  protected readonly currencies = computed(() =>
    this.data.walletAssets
      .active()
      .filter((w) => w.asset.isActive)
      .map((w) => ({
        id: w.asset.id as string,
        ticker: w.asset.ticker,
        name: w.displayName ?? w.asset.name,
      })),
  );
  protected readonly leftToAdd = computed(() =>
    this.currencies().filter((c) => !this.model().currencies.includes(c.id)),
  );
  protected readonly accountsLabel = $localize`:@@dash.accounts:Accounts`;
  protected readonly searchLabel = $localize`:@@dash.searchAccount:Search for an account`;
  protected readonly typeLabel = $localize`:@@dash.cardType:Card type`;

  protected readonly sideLabel = $localize`:@@dash.side:What to count`;
  protected readonly sides: readonly { value: CardSide; label: string }[] = [
    { value: 'Expenses', label: $localize`:@@dash.sideExpenses:Expenses` },
    { value: 'Income', label: $localize`:@@dash.sideIncome:Income` },
  ];
  protected readonly daysLabel = $localize`:@@dash.days:How many days ahead`;
  protected readonly days: readonly { value: string; label: string }[] = PaymentDays.map((d) => ({
    value: String(d),
    label: String(d),
  }));
  protected readonly subjectsLabel = $localize`:@@dash.subjects:Deposits and securities`;
  protected readonly searchSubjectLabel = $localize`:@@dash.searchSubject:Search for a subject`;
  protected readonly groupLabel = $localize`:@@dash.groupBy:Group`;
  protected readonly groupings: readonly { value: CardGrouping; label: string }[] = [
    { value: 'Categories', label: $localize`:@@dash.groupCategories:By categories` },
    { value: 'Folders', label: $localize`:@@dash.groupFolders:By folders` },
  ];

  protected readonly filtered = computed(() => hasFilter(this.model().type));
  protected readonly isTop = computed(() => this.model().type === 'TopCategories');
  protected readonly isFlow = computed(() => this.model().type === 'IncomeExpenses');
  protected readonly isEntries = computed(() => this.model().type === 'Entries');
  protected readonly isPayments = computed(() => this.model().type === 'UpcomingPayments');
  protected readonly usesAccounts = computed(
    () => this.model().type === 'NetWorth' || this.model().type === 'Balances',
  );

  /** The deposits and holdings with their folders, and what was chosen before that is neither any more. */
  protected readonly subjectGroups = computed<readonly CheckGroup[]>(() => {
    const m = this.model();
    const chosen = new Set(m.subjects);
    const found = new Map<string, SubjectView>();
    for (const d of this.data.deposits.active()) found.set(d.subject.id, d.subject);
    for (const h of this.data.holdings.active()) found.set(h.subject.id, h.subject);
    for (const s of this.data.ledger.subjectList()) if (chosen.has(s.id)) found.set(s.id, s);
    const leaves: CheckLeaf[] = [...found.values()].map((s) => ({
      id: s.id,
      label: s.name,
      folder: s.folder,
      idx: s.idx,
      retired: !s.isActive,
    }));
    const nodes = checkNodes(this.data.ledger.subjectTree(), leaves);
    return [{ label: null, nodes: withoutEmptyFolders(nodes, new Set(m.subjectFolders)) }];
  });
  /** The panel names things with the lookups of the ledger filter, so it waits for them. */
  protected readonly ledgerReady = computed(() => this.data.ledger.status() === 'ready');
  protected readonly trees = this.data.ledger.trees;
  /** This month is the card's default, not a filter it was given. */
  protected readonly quietPeriod = computed(() => {
    const f = this.model().filter;
    return requiresPeriod(this.model().type) && f.period === 'this-month' && !f.from && !f.to;
  });

  protected readonly missing = computed(() =>
    this.ledgerReady() ? missingValues(this.model().filter, this.data.ledger.names()) : [],
  );
  private readonly panel = viewChild(LedgerFilterPanel);
  /** A date or an amount range of the filter is not valid: the card is not saved meanwhile. */
  protected readonly rangeInvalid = computed(() => this.filtered() && !!this.panel()?.invalid());
  protected readonly refused = signal(false);
  private readonly sizeChosen = signal(false);

  protected readonly kindName = computed(() => cardKinds[this.model().type].name);
  protected readonly isNetWorth = computed(() => this.model().type === 'NetWorth');

  constructor() {
    effect(() => {
      if (this.filtered() || this.isPayments()) untracked(() => this.data.ensureLedger());
    });
  }

  protected setType(type: CardType): void {
    const names = this.data.ledger.names();
    this.model.update((m) => {
      const next = switchType(m, type, (id) => {
        const folder = names.folder(id);
        return !folder || folder.kind === 'Accounts';
      });
      const after = cardKinds[type];
      // A new card follows the size of its type until a width or a height is chosen.
      return !this.original && !this.sizeChosen()
        ? { ...next, width: String(after.width), height: String(after.height) }
        : next;
    });
  }

  protected chooseSize(): void {
    this.sizeChosen.set(true);
  }

  protected removeMissing(chipId?: string): void {
    this.model.update((m) => {
      const ids = chipId ? [chipId] : this.missing().map((c) => c.id);
      return { ...m, filter: ids.reduce(withoutValue, m.filter) };
    });
  }

  protected setFilter(filter: LedgerFilter): void {
    this.model.update((m) => withFilter(m, filter));
  }

  protected setDays(days: string): void {
    this.model.update((m) => ({ ...m, days }));
  }

  protected chooseSubjects(selection: CheckSelection): void {
    this.model.update((m) => ({
      ...m,
      subjects: selection.items,
      subjectFolders: selection.folders,
    }));
  }

  protected setSide(side: CardSide): void {
    this.model.update((m) => ({ ...m, side }));
  }

  protected setGrouping(groupBy: CardGrouping): void {
    this.model.update((m) => ({ ...m, groupBy }));
  }

  protected choose(selection: CheckSelection): void {
    this.model.update((m) => ({ ...m, accounts: selection.items, folders: selection.folders }));
  }

  protected tickerOf(id: string): string {
    return this.data.assetOf(id as never).ticker;
  }

  protected addCurrency(id: string): void {
    this.model.update((m) =>
      m.currencies.length >= MaxCurrencies || m.currencies.includes(id)
        ? m
        : { ...m, currencies: [...m.currencies, id] },
    );
  }

  protected removeCurrency(id: string): void {
    this.model.update((m) => ({ ...m, currencies: m.currencies.filter((c) => c !== id) }));
  }

  protected removeLabel(id: string): string {
    const ticker = this.tickerOf(id);
    return $localize`:@@dash.removeCurrency:Remove ${ticker}:ticker:`;
  }

  protected widthText(width: number): string {
    return $localize`:@@dash.widthOption:${width}:width: of 12`;
  }

  protected async done(event: Event): Promise<void> {
    event.preventDefault();
    this.refused.set(this.rangeInvalid());
    if (this.refused()) return;
    await submit(this.form, () => {
      this.ref.close(cardOf(this.model(), this.original));
      return Promise.resolve(undefined);
    });
  }
}
