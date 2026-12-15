import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';

import type { FolderId } from '../../api/generated';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import type { FolderLeaves } from './folder-leaves';

export interface MoveLeafData<L> {
  readonly heading: string;
  readonly leaf: L;
  readonly tree: FolderLeaves<L>;
}

/** Where a leaf is moved: the folder (null: top level) and its index among the leaves already there. */
export interface MoveLeafResult {
  readonly folder: FolderId | null;
  readonly index: number;
}

interface PositionOption {
  readonly value: string;
  readonly label: string;
  readonly index: number;
}

const Top = '';
const First = 'first';
const Last = 'last';

/** The move dialog for an account or a wallet asset: radio list of the tree's folders, indented, and the position in the chosen one. */
@Component({
  selector: 'ws-move-leaf-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, Select],
  template: `
    <form (submit)="confirm($event)" novalidate>
      <ws-dialog [heading]="heading" wide>
        <p class="form-note" i18n="@@account.moveNote">“{{ name }}” is {{ currentName() }} now</p>
        <fieldset class="field">
          <legend i18n="@@account.moveWhere">Where to</legend>
          <div role="radiogroup" i18n-aria-label="@@account.moveTargets" aria-label="Target folder">
            <label class="tree-item">
              <input type="radio" value="" [formField]="form.target" />
              <ws-icon name="accounts" [size]="16" />
              <span class="tree-label" i18n="@@account.topLevel">Top level</span>
              @if (current === '') {
                <span class="field-hint" i18n="@@account.hereNow">now here</span>
              }
            </label>
            @for (target of targets; track target.id) {
              <label class="tree-item" [style.--depth]="target.depth">
                <input type="radio" [value]="target.id" [formField]="form.target" />
                <ws-icon name="folder" [size]="16" />
                <span class="tree-label">{{ target.name }}</span>
                @if (target.id === current) {
                  <span class="field-hint" i18n="@@account.hereNow">now here</span>
                }
              </label>
            }
          </div>
        </fieldset>
        <ws-field i18n-label="@@account.position" label="Position" for="move-position">
          <select wsSelect id="move-position" [formField]="form.position">
            @for (option of positions(); track option.value) {
              <option [value]="option.value">{{ option.label }}</option>
            }
          </select>
        </ws-field>
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.cancel"
        >
          Cancel
        </button>
        <button dialogActions wsButton="primary" type="submit" i18n="@@account.moveConfirm">
          Move
        </button>
      </ws-dialog>
    </form>
  `,
})
export class MoveLeafDialog<L> {
  protected readonly ref = inject<DialogRef<MoveLeafResult>>(DialogRef);
  protected readonly data = inject<MoveLeafData<L>>(DIALOG_DATA);

  protected readonly heading = this.data.heading;
  protected readonly name = this.data.tree.label(this.data.leaf);
  protected readonly current: string = this.data.tree.folderOf(this.data.leaf) ?? Top;
  protected readonly targets = this.data.tree.folders.ordered().map((f) => ({
    id: f.id as string,
    name: f.name,
    depth: this.data.tree.folders.depthOf(f.id),
  }));
  protected readonly currentName = computed(() => {
    const folder = this.data.tree.folders.get(this.current as FolderId);
    return folder
      ? $localize`:@@account.inFolderNow:in “${folder.name}:name:”`
      : $localize`:@@account.atTopNow:at the top level`;
  });

  private readonly model = signal({ target: this.current, position: this.currentPosition() });
  protected readonly form = form(this.model);

  /** The leaves of the chosen target (without the moved one): all of them for indexes, the shown ones for labels. */
  private readonly all = computed(() => this.others(true));
  private readonly shown = computed(() => this.others(false));

  protected readonly positions = computed<readonly PositionOption[]>(() => {
    const tree = this.data.tree;
    const all = this.all();
    const shown = this.shown();
    return [
      { value: First, label: $localize`:@@account.posFirst:First`, index: 0 },
      ...shown.slice(0, -1).map((a) => ({
        value: tree.key(a),
        label: $localize`:@@account.posAfter:After “${tree.label(a)}:name:”`,
        index: all.findIndex((x) => tree.key(x) === tree.key(a)) + 1,
      })),
      ...(all.length > 0
        ? [{ value: Last, label: $localize`:@@account.posLast:Last`, index: all.length }]
        : []),
    ];
  });

  constructor() {
    // A position that does not exist in the newly chosen target falls back to the last one.
    effect(() => {
      const options = this.positions();
      const position = this.model().position;
      const fallback = options[options.length - 1]?.value;
      if (fallback !== undefined && !options.some((o) => o.value === position))
        untracked(() => this.model.update((m) => ({ ...m, position: fallback })));
    });
  }

  protected confirm(event: Event): void {
    event.preventDefault();
    const options = this.positions();
    const picked = options.find((o) => o.value === this.model().position);
    const index = (picked ?? options[options.length - 1])?.index ?? 0;
    this.ref.close({ folder: (this.model().target || null) as FolderId | null, index });
  }

  private others(hidden: boolean): readonly L[] {
    const { leaf, tree } = this.data;
    return tree
      .leavesIn((this.model().target || null) as FolderId | null)
      .filter(
        (l) => tree.key(l) !== tree.key(leaf) && (hidden || tree.showHidden || !tree.isHidden(l)),
      );
  }

  private currentPosition(): string {
    const { leaf, tree } = this.data;
    const others = tree
      .leavesIn(tree.folderOf(leaf))
      .filter((l) => tree.key(l) !== tree.key(leaf) && (tree.showHidden || !tree.isHidden(l)));
    const before = others.filter((l) => tree.idx(l) < tree.idx(leaf));
    if (before.length === 0) return First;
    const previous = before[before.length - 1];
    return previous && before.length < others.length ? tree.key(previous) : Last;
  }
}
