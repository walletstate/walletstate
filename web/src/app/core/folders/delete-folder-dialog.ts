import { Component, inject } from '@angular/core';

import type { FolderView } from '../../api/generated';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';

/** What a folder holds besides folders: accounts, categories (accounts of the income and expense trees) or wallet assets. */
export type LeafNoun = 'accounts' | 'categories' | 'assets' | 'subjects';

/** A leaf of the folder as the explanation lists it; `isActive` is false for a retired account or a disabled asset. */
export interface DeleteLeaf {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
}

export interface DeleteFolderData {
  readonly folder: FolderView;
  /** The direct subfolders with the number of leaves in each (and below it); any of them makes the folder impossible to delete. */
  readonly subfolders: readonly { readonly folder: FolderView; readonly leaves: number }[];
  /** The leaves directly in the folder, retired or disabled ones included; any of them makes the folder impossible to delete. */
  readonly leaves: readonly DeleteLeaf[];
  readonly noun: LeafNoun;
}

/** Confirms deleting an empty folder (closes with true), or explains why a folder with subfolders or accounts cannot go. */
@Component({
  selector: 'ws-delete-folder-dialog',
  imports: [Button, DialogLayout],
  template: `
    @if (data.subfolders.length === 0 && data.leaves.length === 0) {
      <ws-dialog [heading]="confirmHeading">
        <p class="form-note" i18n="@@folder.deleteText">
          The folder is empty, so nothing will be lost. Neighbouring folders take its place.
        </p>
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.cancel"
        >
          Cancel
        </button>
        <button dialogActions wsButton="danger" type="button" (click)="ref.close(true)">
          <span i18n="@@folder.delete">Delete</span>
        </button>
      </ws-dialog>
    } @else {
      <ws-dialog [heading]="blockedHeading">
        <p class="form-note">
          <span i18n="@@folder.blockedLead">Move or remove everything inside first:</span>
          @if (data.subfolders.length > 0) {
            <span i18n="@@folder.blockedSubfolders">{data.subfolders.length, plural,
              one {{{ data.subfolders.length }} subfolder}
              other {{{ data.subfolders.length }} subfolders}
            }</span>
          }
          @if (data.subfolders.length > 0 && data.leaves.length > 0) {
            <span i18n="@@folder.blockedAnd">and</span>
          }
          @switch (data.noun) {
            @case ('categories') {
              @if (data.leaves.length > 0) {
                <span i18n="@@folder.blockedCategories">{data.leaves.length, plural,
                  one {{{ data.leaves.length }} category}
                  other {{{ data.leaves.length }} categories}
                }</span>
              }
              <span i18n="@@folder.blockedRetired">(archived ones count too).</span>
            }
            @case ('subjects') {
              @if (data.leaves.length > 0) {
                <span i18n="@@folder.blockedSubjects">{data.leaves.length, plural,
                  one {{{ data.leaves.length }} subject}
                  other {{{ data.leaves.length }} subjects}
                }</span>
              }
              <span i18n="@@folder.blockedRetired">(archived ones count too).</span>
            }
            @case ('assets') {
              @if (data.leaves.length > 0) {
                <span i18n="@@folder.blockedAssets">{data.leaves.length, plural,
                  one {{{ data.leaves.length }} asset}
                  other {{{ data.leaves.length }} assets}
                }</span>
              }
              <span i18n="@@folder.blockedDisabled">(disabled ones count too).</span>
            }
            @default {
              @if (data.leaves.length > 0) {
                <span i18n="@@folder.blockedAccounts">{data.leaves.length, plural,
                  one {{{ data.leaves.length }} account}
                  other {{{ data.leaves.length }} accounts}
                }</span>
              }
              <span i18n="@@folder.blockedRetired">(archived ones count too).</span>
            }
          }
        </p>
        <div class="list">
          @for (s of data.subfolders; track s.folder.id) {
            <div class="row">
              <div class="row-main">
                <div class="row-title">{{ s.folder.name }}</div>
                <div class="row-sub">
                  <span i18n="@@folder.blockedSubfolder">subfolder</span>
                  @if (s.leaves > 0) {
                    ·
                    @switch (data.noun) {
                      @case ('categories') {
                        <span i18n="@@folder.blockedSubCategories">{s.leaves, plural,
                          one {{{ s.leaves }} category}
                          other {{{ s.leaves }} categories}
                        }</span>
                      }
                      @case ('subjects') {
                        <span i18n="@@folder.blockedSubSubjects">{s.leaves, plural,
                          one {{{ s.leaves }} subject}
                          other {{{ s.leaves }} subjects}
                        }</span>
                      }
                      @case ('assets') {
                        <span i18n="@@folder.blockedSubAssets">{s.leaves, plural,
                          one {{{ s.leaves }} asset}
                          other {{{ s.leaves }} assets}
                        }</span>
                      }
                      @default {
                        <span i18n="@@folder.blockedSubAccounts">{s.leaves, plural,
                          one {{{ s.leaves }} account}
                          other {{{ s.leaves }} accounts}
                        }</span>
                      }
                    }
                  }
                </div>
              </div>
            </div>
          }
          @for (leaf of data.leaves; track leaf.id) {
            <div class="row">
              <div class="row-main">
                <div class="row-title">{{ leaf.name }}</div>
                <div class="row-sub">
                  @switch (data.noun) {
                    @case ('categories') {
                      <span i18n="@@folder.blockedCategory">category</span>
                    }
                    @case ('subjects') {
                      <span i18n="@@folder.blockedSubject">subject</span>
                    }
                    @case ('assets') {
                      <span i18n="@@folder.blockedAsset">asset</span>
                    }
                    @default {
                      <span i18n="@@folder.blockedAccount">account</span>
                    }
                  }
                  @if (!leaf.isActive) {
                    ·
                    @if (data.noun === 'assets') {
                      <span i18n="@@folder.blockedDisabledOne">disabled</span>
                    } @else {
                      <span i18n="@@folder.blockedArchived">archived</span>
                    }
                  }
                </div>
              </div>
            </div>
          }
        </div>
        <button
          dialogActions
          wsButton="primary"
          type="button"
          (click)="ref.close()"
          i18n="@@folder.understood"
        >
          Got it
        </button>
      </ws-dialog>
    }
  `,
})
export class DeleteFolderDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<DeleteFolderData>(DIALOG_DATA);

  private readonly name = this.data.folder.name;
  protected readonly confirmHeading = $localize`:@@folder.deleteHeading:Delete folder “${this.name}:name:”?`;
  protected readonly blockedHeading = $localize`:@@folder.blockedHeading:Folder “${this.name}:name:” cannot be deleted`;
}
