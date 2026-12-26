import { afterEach } from 'vitest';

import {
  $,
  all,
  books,
  cleanUp,
  netWorth,
  openWith,
  settle,
  valueAssets,
} from '../../../testing/home-fixture';
import { choose } from '../../../testing/entries-fixture';

const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;

async function click(el: HTMLElement): Promise<void> {
  el.click();
  await settle();
}

async function menu(trigger: string, item: string): Promise<void> {
  await click($<HTMLButtonElement>(`button[aria-label="${trigger}"]`));
  await click(
    all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === item)!,
  );
}

const pickType = (name: string) =>
  click(all<HTMLButtonElement>('.dash-type').find((t) => t.textContent?.trim().startsWith(name))!);
const select = (id: string) => $<HTMLSelectElement>(id);
const chosen = (id: string) => select(id).selectedOptions[0]?.textContent?.trim();

describe('the editor of «Розподіл балансу»', () => {
  afterEach(cleanUp);

  it('Adding an allocation: by types, all accounts, reporting currency, 6 × 5, and saved by accounts', async () => {
    const b = books();
    valueAssets(b);
    await openWith(b, []);
    await menu('Дії з дашбордом «Огляд»', 'Редагувати');
    await click(button('Додати картку'));
    await pickType('Розподіл балансу');
    expect(chosen('#card-group')).toBe('За типами активів');
    expect(Array.from(select('#card-group').options).map((o) => o.textContent?.trim())).toEqual([
      'За типами активів',
      'За рахунками',
      'За папками',
      'Лише активи',
    ]);
    expect(chosen('#card-currency')).toContain('UAH');
    expect([select('#card-width').value, select('#card-height').value]).toEqual(['6', '5']);
    await choose(select('#card-group'), 'За рахунками');
    expect(all('.dash-preview .alloc-row').length).toBeGreaterThan(0);
    expect(all('.dash-preview a')).toHaveLength(0);
    await click(button('Готово'));
    await click(button('Зберегти'));
    const card = b.state.dashboards![0]!.cards[0]!;
    expect(card).toMatchObject({
      width: 6,
      height: 5,
      content: { type: 'Allocation', groupBy: 'Accounts', accounts: [], folders: [] },
    });
    expect(card.content).not.toHaveProperty('currency');
  });

  it('From net worth to allocation: the folder, the first currency and market prices, and both currencies on return', async () => {
    const b = books();
    valueAssets(b);
    await openWith(b, [
      netWorth(
        { folders: [b.banks.id], currencies: [b.usd.id, b.uah.id], prices: 'Market' },
        { title: 'Сума' },
      ),
    ]);
    await menu('Дії з дашбордом «Огляд»', 'Редагувати');
    await menu('Дії з карткою «Сума»', 'Налаштувати');
    await pickType('Розподіл балансу');
    expect(chosen('#card-currency')).toContain('USD');
    expect(select('#card-prices').value).toBe('Market');
    await pickType('Чиста вартість');
    expect(all('.filter-chip').map((c) => c.textContent?.trim())).toEqual(['USD', 'UAH']);
    await pickType('Розподіл балансу');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({
      type: 'Allocation',
      folders: [b.banks.id],
      currency: b.usd.id,
      prices: 'Market',
    });
  });
});
