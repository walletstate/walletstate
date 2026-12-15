import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { TagSummary } from '../../api/generated';
import { settle } from '../../../testing/test-app';
import { type KeyValueTag, TagInput } from './tag-input';

const summaries: TagSummary[] = [
  {
    key: 'bank',
    values: [
      { value: 'mono', count: 3 },
      { value: 'privat', count: 1 },
    ],
  },
  { key: 'type', values: [{ value: 'card', count: 4 }] },
];

@Component({
  imports: [TagInput],
  template: `<ws-tag-input label="Теги" [suggestions]="suggestions()" [(value)]="tags" />`,
})
class Host {
  readonly suggestions = signal<readonly TagSummary[]>(summaries);
  readonly tags = signal<readonly KeyValueTag[]>([{ name: 'bank', value: 'mono' }]);
}

const input = () => document.querySelector<HTMLInputElement>('ws-tag-input input')!;
const options = () =>
  Array.from(document.querySelectorAll<HTMLElement>('ws-tag-input [role="option"]'));

async function typeText(value: string): Promise<void> {
  input().focus();
  input().value = value;
  input().dispatchEvent(new Event('input'));
  await settle();
}

async function press(key: string): Promise<void> {
  input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  await settle();
}

describe('tag input suggestions', () => {
  let host: Host;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    host = fixture.componentInstance;
    await settle();
  });

  afterEach(() =>
    document.querySelectorAll('ws-tag-input').forEach((e) => e.parentElement?.remove()),
  );

  it('suggests keys with a few values, the key the entity has greyed and last', async () => {
    await typeText('');
    expect(options().map((o) => o.querySelector('b')?.textContent)).toEqual(['type', 'bank']);
    expect(options().map((o) => o.querySelector('.tag-suggest-hint')?.textContent?.trim())).toEqual(
      ['card', 'вже додано'],
    );
    expect(options()[1]!.getAttribute('aria-disabled')).toBe('true');
  });

  it('suggests the values of the key after =, with counts, and adds the chosen one', async () => {
    await typeText('bank=p');
    expect(options().map((o) => o.querySelector('.tag-value')?.textContent)).toEqual(['privat']);
    options()[0]!.click();
    await settle();
    expect(host.tags()).toEqual([
      { name: 'bank', value: 'mono' },
      { name: 'bank', value: 'privat' },
    ]);
    expect(input().value).toBe('');
  });

  it('puts key= into the input when a key is chosen', async () => {
    await typeText('ty');
    options()[0]!.click();
    await settle();
    expect(input().value).toBe('type=');
    expect(options().map((o) => o.querySelector('.tag-value')?.textContent)).toEqual(['card']);
  });

  it('moves through the list with the arrows and takes the active option on Enter', async () => {
    await typeText('bank=');
    await press('ArrowDown');
    await press('ArrowDown');
    await press('Enter');
    expect(host.tags().at(-1)).toEqual({ name: 'bank', value: 'privat' });
  });

  it('closes the list on Escape', async () => {
    await typeText('ba');
    expect(options().length).toBe(1);
    await press('Escape');
    expect(options().length).toBe(0);
  });

  it('still adds a tag nobody has used', async () => {
    await typeText('trip=lviv');
    await press('Enter');
    expect(host.tags().at(-1)).toEqual({ name: 'trip', value: 'lviv' });
  });

  it('works without suggestions', async () => {
    host.suggestions.set([]);
    await typeText('x');
    expect(options()).toEqual([]);
    await typeText('x=1');
    await press('Enter');
    expect(host.tags().at(-1)).toEqual({ name: 'x', value: '1' });
  });
});
