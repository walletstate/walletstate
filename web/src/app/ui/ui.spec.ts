import { provideHttpClient } from '@angular/common/http';
import { ApplicationRef as ApplicationRefLike, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Amount } from './amount/amount';
import { Button, IconButton } from './button/button';
import { Card } from './card/card';
import { Checkbox } from './checkbox/checkbox';
import { Chip } from './chip/chip';
import { Field, Input, Select } from './field/field';
import { Icon } from './icon/icon';
import type { IconActions } from '../core/icons/icons-store';
import type { IconView } from '../api/generated';
import { IconPicker } from './icon-picker/icon-picker';
import { Pill } from './pill/pill';
import { Row } from './row/row';
import { Segmented } from './segmented/segmented';
import { Empty, ErrorState, SkeletonRows } from './states/states';
import { Switch } from './switch/switch';
import { Tabs } from './tabs/tabs';
import { Tag } from './tag/tag';
import { type KeyValueTag, TagInput } from './tag-input/tag-input';
import { Tree, type TreeNode } from './tree/tree';

const uah = { type: 'fiat', ticker: 'UAH', symbol: '₴' };

@Component({
  imports: [
    Amount,
    Button,
    Card,
    Checkbox,
    Chip,
    Empty,
    ErrorState,
    Field,
    Icon,
    IconButton,
    IconPicker,
    Input,
    Pill,
    Row,
    Segmented,
    Select,
    SkeletonRows,
    Switch,
    Tabs,
    Tag,
    TagInput,
    Tree,
  ],
  template: `
    <button id="primary" wsButton="primary" size="sm">Зберегти</button>
    <button id="danger" wsButton="danger">Видалити</button>
    <a id="ghost" wsButton="ghost" size="lg" href="/">Назад</a>
    <button id="icon" wsIconButton label="Більше"><ws-icon name="more" /></button>
    <ws-card id="card" heading="Баланс">Тіло</ws-card>
    <ws-card id="list" [padded]="false"
      ><ws-row heading="Сільпо" sub="Продукти" clickable>1</ws-row></ws-card
    >
    <ws-chip id="chip" tone="accent" size="sm">ДМ</ws-chip>
    <ws-pill id="pill" tone="pos" dot>Активний</ws-pill>
    <ws-tag id="tag" name="trip" value="japan" removable />
    <ws-field id="field" label="Назва" hint="Як видно у списках"
      ><input wsInput [wsInvalid]="true"
    /></ws-field>
    <select id="select" wsSelect>
      <option>Актив</option>
    </select>
    <ws-checkbox id="checkbox" [(checked)]="checked">Показувати</ws-checkbox>
    <ws-switch id="switch" [(checked)]="checked" label="Активний" />
    <ws-segmented id="segmented" [options]="periods" [(value)]="period" label="Період" />
    <ws-tabs id="tabs" [tabs]="periods" [(value)]="period" label="Вкладки" />
    <ws-tree id="tree" [nodes]="tree" label="Рахунки" [(selected)]="selected" />
    <ws-amount id="neg" value="-810.74" [asset]="uah" direction />
    <ws-amount id="precise" value="1234567.891" [asset]="uah" />
    <ws-empty id="empty" heading="Ще немає операцій" text="Тут з'являться операції." />
    <ws-skeleton-rows id="skeleton" [count]="2" />
    <ws-error-state id="error" heading="Не вдалося" [failure]="failure" />
    <ws-tag-input id="tags" label="Теги" [(value)]="tags" />
    <ws-icon-picker
      id="picker"
      purpose="Categories"
      [icons]="icons"
      [actions]="actions"
      [(value)]="icon"
    />
  `,
})
class Gallery {
  readonly uah = uah;
  readonly checked = signal(false);
  readonly period = signal<'month' | 'year'>('month');
  readonly periods = [
    { value: 'month' as const, label: 'Місяць' },
    { value: 'year' as const, label: 'Рік' },
  ];
  readonly selected = signal<string | null>(null);
  readonly tree: readonly TreeNode[] = [
    {
      id: 'banks',
      label: 'Банки',
      icon: 'folder',
      children: [{ id: 'mono', label: 'Mono Black', icon: 'card' }],
    },
  ];
  readonly failure = { kind: 'unknown' as const, status: 0, requestId: 'req-1' };
  readonly tags = signal<readonly KeyValueTag[]>([{ name: 'trip', value: 'japan' }]);
  readonly icons: readonly IconView[] = [
    {
      id: 'a'.repeat(64),
      scope: 'Wallet',
      contentType: 'image/png',
      purposes: ['Categories'],
      keywords: ['продукти'],
      createdAt: '2026-11-27T10:00:00Z',
    },
    {
      id: 'b'.repeat(64),
      scope: 'Global',
      contentType: 'image/png',
      purposes: ['Assets'],
      keywords: [],
      createdAt: '2026-11-27T10:00:00Z',
    },
  ];
  readonly actions: IconActions = {
    status: signal('ready' as const).asReadonly(),
    reload: () => undefined,
    upload: () => Promise.resolve({ ok: false, message: 'no' }),
    edit: () => Promise.resolve(null),
  };
  readonly icon = signal<string | null>('a'.repeat(64));
}

describe('design-system components', () => {
  let root: HTMLElement;
  let gallery: Gallery;
  const $ = (selector: string) => root.querySelector<HTMLElement>(selector) as HTMLElement;
  const classes = (selector: string) => Array.from($(selector).classList);

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    const fixture = TestBed.createComponent(Gallery);
    await fixture.whenStable();
    root = fixture.nativeElement as HTMLElement;
    gallery = fixture.componentInstance;
  });

  it('buttons carry the reference variant and size classes', () => {
    expect(classes('#primary')).toEqual(expect.arrayContaining(['btn', 'btn-primary', 'btn-sm']));
    expect(classes('#danger')).toEqual(expect.arrayContaining(['btn', 'btn-danger']));
    expect(classes('#ghost')).toEqual(expect.arrayContaining(['btn', 'btn-ghost', 'btn-lg']));
    expect(classes('#icon')).toContain('icon-btn');
    expect($('#icon').getAttribute('aria-label')).toBe('Більше');
  });

  it('cards, rows, chips, pills and tags render the reference markup', () => {
    expect(classes('#card')).toContain('card');
    expect($('#card .card-head h3').textContent).toBe('Баланс');
    expect(classes('#list')).toEqual(expect.arrayContaining(['card', 'list']));
    expect(classes('#list ws-row')).toEqual(expect.arrayContaining(['row', 'clickable']));
    expect($('#list .row-sub').textContent).toBe('Продукти');
    expect(classes('#chip')).toEqual(expect.arrayContaining(['chip', 'chip-sm']));
    expect(classes('#pill')).toEqual(expect.arrayContaining(['pill', 'pill-pos', 'pill-dot']));
    expect($('#tag b').textContent).toBe('trip');
    expect($('#tag .tag-remove')).toBeTruthy();
  });

  it('fields show the hint and the error state of the control', () => {
    expect(classes('#field')).toContain('field');
    expect($('#field .field-hint').textContent).toBe('Як видно у списках');
    expect(classes('#field input')).toEqual(expect.arrayContaining(['input', 'is-error']));
    expect(classes('#select')).toContain('select');
  });

  it('checkbox and switch toggle and show the on state', async () => {
    $('#switch button').click();
    await TestBed.inject(ApplicationRefLike).whenStable();
    expect(gallery.checked()).toBe(true);
    expect(classes('#switch button')).toContain('on');
    expect($('#switch button').getAttribute('aria-checked')).toBe('true');
    expect(classes('#checkbox .checkbox')).toContain('on');
  });

  it('segmented control and tabs select by click and arrows', async () => {
    const [, year] = Array.from(root.querySelectorAll<HTMLElement>('#segmented button'));
    year?.click();
    await TestBed.inject(ApplicationRefLike).whenStable();
    expect(gallery.period()).toBe('year');
    expect(classes('#tabs .tab:last-child')).toContain('active');
    $('#tabs .tab.active').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await TestBed.inject(ApplicationRefLike).whenStable();
    expect(gallery.period()).toBe('month');
  });

  it('tree selects with click and collapses folders', async () => {
    expect(root.querySelectorAll('#tree .tree-item')).toHaveLength(2);
    $('#tree [data-id="banks"]').click();
    await TestBed.inject(ApplicationRefLike).whenStable();
    expect(gallery.selected()).toBe('banks');
    expect(classes('#tree [data-id="banks"]')).toEqual(
      expect.arrayContaining(['selected', 'collapsed']),
    );
    expect(root.querySelectorAll('#tree .tree-item')).toHaveLength(1);
  });

  it('amounts follow the formatting rules and reveal full precision', () => {
    expect(classes('#neg')).toEqual(expect.arrayContaining(['amount', 'amount-neg']));
    expect($('#neg').textContent).toBe('−810,74 ₴');
    expect($('#precise').getAttribute('data-full')).toBe('1 234 567,891 ₴');
    expect($('#precise').getAttribute('tabindex')).toBe('0');
  });

  it('states: empty, skeleton and error with request id', () => {
    expect(classes('#empty')).toEqual(expect.arrayContaining(['card', 'empty']));
    expect(root.querySelectorAll('#skeleton .row')).toHaveLength(2);
    expect($('#error .request-id').textContent).toContain('req-1');
  });

  it('tag input adds on Enter and removes the last on Backspace', async () => {
    const input = $('#tags input') as HTMLInputElement;
    input.value = 'owner=A';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await TestBed.inject(ApplicationRefLike).whenStable();
    expect(gallery.tags()).toEqual([
      { name: 'trip', value: 'japan' },
      { name: 'owner', value: 'A' },
    ]);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }));
    expect(gallery.tags()).toHaveLength(1);
  });

  it('icon picker lists matching icons first and selects one', async () => {
    $('#picker button[aria-haspopup]').click();
    await TestBed.inject(ApplicationRefLike).whenStable();
    expect($('#picker .pic-group').textContent).toBe('Для категорій');
    const radios = Array.from(root.querySelectorAll<HTMLElement>('#picker [role=radio]'));
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Без іконки',
      'продукти',
      'Іконка',
    ]);
    expect(classes('#picker .pic-cell.selected')).toContain('pic-cell');
    radios[0]?.click();
    await TestBed.inject(ApplicationRefLike).whenStable();
    expect(gallery.icon()).toBeNull();
    expect(root.querySelector('#picker .pic-panel')).toBeNull();
  });
});
