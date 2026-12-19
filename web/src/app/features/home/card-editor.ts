import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';

import type { Card } from '../../api/generated';
import { accountName } from '../../core/entries/entry-lookups';
import { ruleText } from '../../core/errors/rule-text';
import { type CheckGroup, type CheckLeaf, checkNodes } from '../../core/ledger-filter/check-nodes';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { type CheckSelection, CheckTree } from '../../ui/ledger-filter/check-tree';
import { CardData } from './card-data';
import { type EditorModel, cardOf, editorModel } from './card-editor-model';
import { CardFrame } from './card-frame';
import { cardKinds, cardTypes } from './cards/card-kinds';
import { type CardType, MaxCurrencies, MaxHeight, Widths } from './cards/card-model';
import { MaxChosen } from './cards/card-model';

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

  protected readonly kindName = computed(() => cardKinds[this.model().type].name);
  protected readonly isNetWorth = computed(() => this.model().type === 'NetWorth');

  protected setType(type: CardType): void {
    this.model.update((m) => ({ ...m, type }));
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
    await submit(this.form, () => {
      this.ref.close(cardOf(this.model(), this.original));
      return Promise.resolve(undefined);
    });
  }
}
