import { $, all, entry, ledger, text } from '../../../testing/entries-fixture';
import { cleanUp, startApp } from '../../../testing/test-app';

describe('entry page subjects', () => {
  afterEach(cleanUp);

  it('shows the subject of a posting as a link to its page, and none on the other postings', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.bankUah, f.uah.id, '-91900', f.flat],
          [f.conversion, f.uah.id, '91800'],
          [f.conversion, f.usd.id, '-2000'],
          [f.bankUsd, f.usd.id, '2000', f.flat],
          [f.commission, f.uah.id, '100', f.flat],
        ],
        { kind: 'Exchange', datetime: '2026-11-26T09:05:00Z' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    const links = all<HTMLAnchorElement>('.card .row .pill-link');
    expect(text(links)).toEqual(['Квартира', 'Квартира', 'Квартира']);
    expect(links[0]!.getAttribute('href')).toBe(`/subjects/${l.flat.id}`);
    const rows = all('.card .list .row').slice(0, 5);
    expect(rows.map((r) => r.querySelectorAll('.pill-link').length)).toEqual([1, 0, 0, 1, 1]);
    expect($('.card .row .row-title[href]').textContent).toBe('Банки › Bank UAH');
  });

  it('shows no subject link on an entry without subjects', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-10'],
          [f.groceries, f.uah.id, '10'],
        ],
        { kind: 'Spending' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    expect(document.querySelector('.pill-link')).toBeNull();
  });
});
