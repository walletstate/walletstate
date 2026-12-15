import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';

import type { FolderView, FolderId } from '../../api/generated';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import type { FolderTree, Target } from './folder-tree';

export interface MoveFolderData {
  readonly folder: FolderView;
  readonly tree: FolderTree;
}

/** Where a folder is moved: the new parent (or null) and the index among the siblings left there. */
export interface MoveFolderResult {
  readonly parent: FolderId | null;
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

/** The move dialog: radio list of allowed targets, indented, and the position in the chosen one. */
@Component({
  selector: 'ws-move-folder-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, Select],
  template: `
    <form (submit)="confirm($event)" novalidate>
      <ws-dialog i18n-heading="@@folder.moveHeading" heading="Move folder" wide>
        @if (subfolders === 0) {
          <p class="form-note" i18n="@@folder.moveSubNone">“{{ data.folder.name }}”</p>
        } @else {
          <p class="form-note" i18n="@@folder.moveSub">
            “{{ data.folder.name }}” with
            {subfolders, plural,
              one {{{ subfolders }} subfolder}
              other {{{ subfolders }} subfolders}
            }
          </p>
        }
        <fieldset class="field">
          <legend i18n="@@folder.moveWhere">Where to</legend>
          <div
            role="radiogroup"
            i18n-aria-label="@@folder.moveTargets"
            aria-label="New parent folder"
          >
            @for (target of targets; track target.parent ?? '') {
              <label class="tree-item" [style.--depth]="target.depth - (target.folder ? 1 : 0)">
                <input type="radio" [value]="target.parent ?? ''" [formField]="form.target" />
                <ws-icon [name]="target.folder ? 'folder' : 'accounts'" [size]="16" />
                <span class="tree-label">
                  @if (target.folder; as f) {
                    {{ f.name }}
                  } @else {
                    <span i18n="@@folder.topLevel">Top level</span>
                  }
                </span>
                @if ((target.parent ?? '') === current) {
                  <span class="field-hint" i18n="@@folder.hereNow">now here</span>
                }
              </label>
            }
          </div>
          <span class="field-hint" i18n="@@folder.moveHint">
            The folder itself, its subfolders and folders that would make the tree deeper than 5
            levels are not shown.
          </span>
        </fieldset>
        <ws-field [label]="positionLabel()" for="move-position">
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
        <button dialogActions wsButton="primary" type="submit" i18n="@@folder.moveConfirm">
          Move
        </button>
      </ws-dialog>
    </form>
  `,
})
export class MoveFolderDialog {
  protected readonly ref = inject<DialogRef<MoveFolderResult>>(DialogRef);
  protected readonly data = inject<MoveFolderData>(DIALOG_DATA);

  protected readonly targets: readonly Target[] = this.data.tree.targets(this.data.folder.id);
  protected readonly current = this.data.folder.parent ?? Top;
  protected readonly subfolders = this.data.tree.descendants(this.data.folder.id).length;

  private readonly model = signal({
    target: this.current as string,
    position: this.currentPosition(),
  });
  protected readonly form = form(this.model);

  /** The folders already in the chosen target, without the moved one. */
  private readonly others = computed(() =>
    this.data.tree
      .children((this.model().target || null) as FolderId | null)
      .filter((f) => f.id !== this.data.folder.id),
  );

  protected readonly positions = computed<readonly PositionOption[]>(() => {
    const others = this.others();
    return [
      { value: First, label: $localize`:@@folder.posFirst:First`, index: 0 },
      ...others.slice(0, -1).map((f, i) => ({
        value: f.id as string,
        label: $localize`:@@folder.posAfter:After “${f.name}:name:”`,
        index: i + 1,
      })),
      ...(others.length > 0
        ? [{ value: Last, label: $localize`:@@folder.posLast:Last`, index: others.length }]
        : []),
    ];
  });

  protected readonly positionLabel = computed(() => {
    const parent = this.data.tree.get((this.model().target || '') as FolderId);
    return parent
      ? $localize`:@@folder.posIn:Position in “${parent.name}:name:”`
      : $localize`:@@folder.posTop:Position at the top level`;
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
    const target = this.model().target;
    const options = this.positions();
    const picked = options.find((o) => o.value === this.model().position);
    const index = (picked ?? options[options.length - 1])?.index ?? 0;
    this.ref.close({ parent: (target || null) as FolderId | null, index });
  }

  private currentPosition(): string {
    const { folder, tree } = this.data;
    const others = tree.children(folder.parent ?? null).filter((f) => f.id !== folder.id);
    const before = others.filter((f) => f.idx < folder.idx);
    if (before.length === 0) return First;
    const previous = before[before.length - 1];
    return previous && before.length < others.length ? (previous.id as string) : Last;
  }
}
