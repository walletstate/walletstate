import { Component, computed, effect, inject, signal, untracked } from '@angular/core';

import { AdminApi, type ApiError, type IconPurpose, type IconView } from '../../api/generated';
import { iconFailureText } from '../../core/icons/icons-store';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import {
  badFileText,
  fitsIcon,
  iconName,
  iconPurposes,
  iconTypes,
  matchesSearch,
  purposeLabel,
} from '../../core/icons/icon-text';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { EntityIcon } from '../../ui/entity-icon/entity-icon';
import { Icon } from '../../ui/icon/icon';
import { KeywordInput } from '../../ui/keyword-input/keyword-input';
import { PurposePills } from '../../ui/purpose-pills/purpose-pills';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { GlobalIconUploadDialog, type GlobalIconUploadData } from './global-icon-upload-dialog';

/** The most global icons there can be. */
const limit = 1000;
const pageSize = 60;

/** Administration → Icons: the global icons as a grid, filtered by keyword and purpose, with upload and editing. */
@Component({
  selector: 'ws-global-icons-page',
  imports: [Button, Empty, EntityIcon, ErrorState, Icon, KeywordInput, PurposePills, SkeletonRows],
  templateUrl: './global-icons-page.html',
})
export class GlobalIconsPage {
  private readonly api = inject(AdminApi);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);

  protected readonly accept = iconTypes.join(',');
  protected readonly purposes = iconPurposes;

  protected readonly items = signal<readonly IconView[]>([]);
  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly search = signal('');
  protected readonly purpose = signal<IconPurpose | null>(null);
  protected readonly shown = signal(pageSize);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  protected readonly editPurposes = signal<readonly IconPurpose[]>([]);
  protected readonly editKeywords = signal<readonly string[]>([]);
  protected readonly saving = signal(false);
  protected readonly editError = signal<string | null>(null);

  protected readonly filtered = computed(() =>
    this.items().filter(
      (i) =>
        matchesSearch(i, this.search()) &&
        (this.purpose() === null || i.purposes.includes(this.purpose() as IconPurpose)),
    ),
  );
  protected readonly visible = computed(() => this.filtered().slice(0, this.shown()));
  protected readonly selected = computed(() => {
    const id = this.selectedId();
    return id ? this.items().find((i) => i.id === id) : undefined;
  });
  protected readonly count = computed(() => {
    const n = this.items().length;
    return $localize`:@@icons.admin.count:${n}:n: of ${limit}:max:`;
  });

  constructor() {
    void this.load();
    effect(() => {
      const icon = this.selected();
      untracked(() => {
        this.editPurposes.set(icon?.purposes ?? []);
        this.editKeywords.set(icon?.keywords ?? []);
        this.editError.set(null);
      });
    });
  }

  protected async load(): Promise<void> {
    this.status.set('loading');
    const r = await request(this.api.listGlobalIcons());
    if (r.ok) {
      this.items.set(r.value);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  protected name(icon: IconView): string {
    return iconName(icon);
  }

  protected purposeText(icon: IconView): string {
    return icon.purposes.length
      ? icon.purposes.map(purposeLabel).join(' · ')
      : $localize`:@@icons.admin.noPurposes:no purposes`;
  }

  protected keywordText(icon: IconView): string {
    return icon.keywords.length > 1
      ? icon.keywords.slice(1).join(', ')
      : $localize`:@@icons.admin.noKeywords:no more keywords`;
  }

  protected purposeFilterText(purpose: IconPurpose): string {
    return purposeLabel(purpose);
  }

  protected details(icon: IconView): string {
    const kind =
      icon.contentType === 'image/svg+xml' ? 'SVG' : icon.contentType.slice(6).toUpperCase();
    return `${kind} · ${icon.id.slice(0, 4)}…${icon.id.slice(-4)}`;
  }

  protected setSearch(text: string): void {
    this.search.set(text);
    this.shown.set(pageSize);
  }

  protected setPurpose(purpose: IconPurpose | null): void {
    this.purpose.set(purpose);
    this.shown.set(pageSize);
  }

  protected more(): void {
    this.shown.update((n) => n + pageSize);
  }

  protected select(icon: IconView): void {
    this.selectedId.set(icon.id);
  }

  protected picked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!fitsIcon(file)) {
      this.notice.set(badFileText());
      return;
    }
    this.notice.set(null);
    const ref = this.dialogs.open<IconView, GlobalIconUploadData>(GlobalIconUploadDialog, { file });
    ref.closed.subscribe((icon) => {
      if (!icon) return;
      this.items.update((l) => (l.some((i) => i.id === icon.id) ? l : [...l, icon]));
      this.selectedId.set(icon.id);
    });
  }

  protected async saveEdit(): Promise<void> {
    const icon = this.selected();
    if (!icon || this.saving()) return;
    this.saving.set(true);
    const r = await request(
      this.api.editGlobalIcon(icon.id, {
        purposes: this.editPurposes(),
        keywords: this.editKeywords(),
      }),
    );
    this.saving.set(false);
    if (!r.ok) {
      this.editError.set(iconFailureText(r.failure));
      return;
    }
    this.items.update((l) => l.map((i) => (i.id === icon.id ? r.value : i)));
    this.toasts.show('ok', $localize`:@@icons.admin.saved:Changes saved`);
  }

  protected cancelEdit(): void {
    this.selectedId.set(null);
  }
}
