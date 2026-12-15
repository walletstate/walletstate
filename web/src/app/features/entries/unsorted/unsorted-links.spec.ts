import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';

import { $, all, button, dialog, entry, text, toasts } from '../../../../testing/entries-fixture';
import { MergeTime } from '../../../../testing/fake-unsorted';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';
import { unsortedLedger } from '../../../../testing/unsorted-ledger';

const merges = (calls: string[]) =>
  calls.filter((c) => c.includes('/api/unsorted/merges?') || c === 'GET /api/unsorted/merges');

/** A wallet with a transfer a merge made of two halves, and what the fake server knows of that merge. */
function merged() {
  const l = unsortedLedger((f, half) => [
    half(f.monoBlack, '-500', { description: 'На білу картку', datetime: '2026-12-14T12:05:00Z' }),
    half(f.bankUah, '500', { description: 'З чорної картки', datetime: '2026-12-14T12:05:30Z' }),
  ]);
  return l;
}

async function merge(l: ReturnType<typeof merged>, automatic: boolean) {
  const [out, into] = l.state.entries;
  await startApp(l.state, '/entries/unsorted');
  button("Об'єднати").click();
  await settle();
  l.state.merges = l.state.merges!.map((m) => ({ ...m, automatic }));
  cleanUp();
  TestBed.resetTestingModule();
  return { out: out!, into: into! };
}

describe('the merge in «Операції» and on the entry page', () => {
  afterEach(cleanUp);

  it('links «Нерозібране» with the count while the queue is not empty', async () => {
    const l = merged();
    await startApp(l.state, '/entries');
    const link = $<HTMLAnchorElement>('.toolbar-actions a');
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe('Нерозібране 2');
    expect(link.getAttribute('href')).toBe('/entries/unsorted');
  });

  it('has no link when nothing is unsorted', async () => {
    const l = unsortedLedger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-5'],
          [f.groceries, f.uah.id, '5'],
        ],
        { kind: 'Spending' },
      ),
    ]);
    await startApp(l.state, '/entries');
    expect(all('.toolbar-actions a').length).toBe(0);
  });

  it('says on the page of a merged transfer that it was merged, and when', async () => {
    const l = merged();
    const { out } = await merge(l, true);
    l.state.merges = l.state.merges!.map((m) => ({ ...m, mergedAt: MergeTime }));
    await startApp(l.state, `/entries/${out.id}`);
    const card = $('.un-merge');
    expect(card.querySelector('b')?.textContent).toBe("Об'єднано з двох операцій");
    expect(card.querySelector('p')?.textContent).toContain('14 грудня 2026, 16:05 · автоматично');
    expect(card.querySelector('button')?.textContent?.trim()).toBe("Роз'єднати");
  });

  it('names the member who merged, and leaves the name out when it is not known', async () => {
    const l = merged();
    const { out } = await merge(l, false);
    await startApp(l.state, `/entries/${out.id}`);
    expect($('.un-merge p').textContent).toContain('· John');
    l.state.merges = l.state.merges!.map((m) => ({ ...m, mergedBy: '77' as typeof m.mergedBy }));
    cleanUp();
    TestBed.resetTestingModule();
    await startApp(l.state, `/entries/${out.id}`);
    expect($('.un-merge p').textContent).not.toContain('·');
  });

  it('undoes the merge after a confirmation, with a toast and both entries in the queue', async () => {
    const l = merged();
    const { out } = await merge(l, true);
    await startApp(l.state, `/entries/${out.id}`);
    $('.un-merge button').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe("Роз'єднати переказ?");
    expect(text(all('.cdk-dialog-container .row-title'))).toEqual([
      'На білу картку',
      'З чорної картки',
    ]);
    $<HTMLButtonElement>('.cdk-dialog-container .btn-primary').click();
    await settle();
    expect(toasts().at(-1)).toEqual(["Роз'єднано", 'Обидві операції знову в черзі']);
    expect(l.state.entries.map((e) => e.kind ?? null)).toEqual([null, null]);
    expect(all('.un-merge').length).toBe(0);
  });

  it('takes the toast of the merge away when it is undone on the page of the transfer', async () => {
    const l = merged();
    const [out] = l.state.entries;
    await startApp(l.state, '/entries/unsorted');
    button("Об'єднати").click();
    await settle();
    await TestBed.inject(Router).navigateByUrl(`/entries/${out!.id}`);
    await settle();
    expect(toasts().map((t) => t[0])).toEqual(["Об'єднано в переказ"]);
    $('.un-merge button').click();
    await settle();
    $<HTMLButtonElement>('.cdk-dialog-container .btn-primary').click();
    await settle();
    expect(toasts().map((t) => t[0])).toEqual(["Роз'єднано"]);
  });

  it('reads merges for an entry past its first version only', async () => {
    const l = unsortedLedger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-5'],
          [f.groceries, f.uah.id, '5'],
        ],
        { kind: 'Spending' },
      ),
      entry(
        [
          [f.monoBlack, f.uah.id, '-5'],
          [f.groceries, f.uah.id, '5'],
        ],
        { kind: 'Spending', version: 2 },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    expect(merges(l.state.calls)).toEqual([]);
    cleanUp();
    TestBed.resetTestingModule();
    await startApp(l.state, `/entries/${l.state.entries[1]!.id}`);
    expect(merges(l.state.calls).length).toBe(1);
    expect(all('.un-merge').length).toBe(0);
  });

  it('forgets the merge when another entry is opened', async () => {
    const l = merged();
    const { out } = await merge(l, true);
    await startApp(l.state, `/entries/${out.id}`);
    expect(all('.un-merge').length).toBe(1);
    const other = entry(
      [
        [l.monoBlack, l.uah.id, '-5'],
        [l.groceries, l.uah.id, '5'],
      ],
      { kind: 'Spending' },
    );
    l.state.entries = [...l.state.entries, other];
    await TestBed.inject(Router).navigateByUrl(`/entries/${other.id}`);
    await settle();
    expect(all('.un-merge').length).toBe(0);
  });

  it('opens the merged transfer from the address of the entry it absorbed', async () => {
    const l = merged();
    const { out, into } = await merge(l, true);
    cleanUp();
    TestBed.resetTestingModule();
    const harness = await startApp(l.state, `/entries/${into.id}`);
    expect(TestBed.inject(Router).url).toBe(`/entries/${out.id}`);
    expect($('.un-merge')).toBeTruthy();
    expect(harness).toBeTruthy();
  });

  it('shows «не знайдено» for an address nothing merged was at', async () => {
    const l = merged();
    await startApp(l.state, '/entries/99999');
    expect($('.error-state').textContent).toContain('Не вдалося завантажити');
  });
});
