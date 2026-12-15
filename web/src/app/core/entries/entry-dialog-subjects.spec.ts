import {
  $,
  all,
  choose,
  entry,
  fill,
  ledger,
  pickTab,
  submitDialog,
  text,
} from '../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

type State = ReturnType<typeof ledger>['state'];

const open = async (state: State) => {
  await startApp(state, '/entries');
  $<HTMLButtonElement>('.topbar .new-entry').click();
  await settle();
};

const subjectsOf = (state: State) => state.entries[0]!.postings.map((p) => p.subject ?? null);
const selectedTab = () =>
  $('.cdk-dialog-container [role="tab"][aria-selected="true"]').textContent?.trim();
const lineSubjects = () =>
  all<HTMLSelectElement>('.cdk-dialog-container .line-row select[aria-label^="Об\'єкт"]').map(
    (s) => s.value,
  );

async function edit(state: State): Promise<void> {
  await startApp(state, `/entries/${state.entries[0]!.id}`);
  $<HTMLButtonElement>('.scroll-area .btn-soft').click();
  await settle();
}

describe('entry dialog subjects', () => {
  afterEach(cleanUp);

  it('offers the active subjects on every simple tab, none chosen', async () => {
    const l = ledger();
    await open(l.state);
    for (const tab of ['Витрата', 'Дохід', 'Переказ', 'Обмін']) {
      await pickTab(tab);
      const select = $<HTMLSelectElement>('#entry-subject');
      expect(text(Array.from(select.options))).toEqual(["Без об'єкта", 'Квартира', 'Депозит']);
      expect(select.value).toBe('');
    }
  });

  it('puts the subject of a spending on the category posting', async () => {
    const l = ledger();
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Mono Black');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '300');
    await choose($('#entry-subject'), 'Квартира');
    await submitDialog();
    expect(subjectsOf(l.state)).toEqual([null, l.flat.id]);
  });

  it('puts the subject of a transfer on both accounts and the fee', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Переказ');
    await choose($('#entry-from'), 'Банки › Mono Black');
    await choose($('#entry-to'), 'Банки › Bank UAH');
    await fill('#entry-amount', '500');
    await choose($('#entry-fee-category'), 'Банк › Комісії');
    await fill('#entry-fee-amount', '5');
    await choose($('#entry-subject'), 'Депозит');
    await submitDialog();
    expect(subjectsOf(l.state)).toEqual([l.deposit.id, l.deposit.id, l.deposit.id]);
  });

  it('sends no subject when none is chosen', async () => {
    const l = ledger();
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Mono Black');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '3');
    await submitDialog();
    expect(subjectsOf(l.state)).toEqual([null, null]);
  });

  it('has a subject per posting on the advanced tab', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Розширена');
    expect(
      all<HTMLElement>('.cdk-dialog-container .line-row')[0]!.children[3]!.querySelector('option')!
        .textContent,
    ).toContain('Без об');
    await choose($('select[aria-label="Рахунок, рух 1"]'), 'Банки › Bank UAH');
    await fill('input[aria-label="Сума, рух 1"]', '-100');
    await choose($('select[aria-label="Рахунок, рух 2"]'), 'Їжа › Продукти');
    await fill('input[aria-label="Сума, рух 2"]', '100');
    await choose($('select[aria-label="Об\'єкт, рух 2"]'), 'Квартира');
    await submitDialog();
    expect(subjectsOf(l.state)).toEqual([null, l.flat.id]);
  });

  it('carries the subject of a simple tab to the advanced postings', async () => {
    const l = ledger();
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Mono Black');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '300');
    await choose($('#entry-subject'), 'Квартира');
    await pickTab('Розширена');
    expect(lineSubjects()).toEqual(['', l.flat.id]);
  });

  it('opens an edited entry on the simple tab when the subject sits where the form puts it', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-300'],
          [f.groceries, f.uah.id, '300', f.flat],
        ],
        { kind: 'Spending', datetime: '2026-11-25T09:05:00Z' },
      ),
    ]);
    await edit(l.state);
    expect(selectedTab()).toBe('Витрата');
    expect($<HTMLSelectElement>('#entry-subject').value).toBe(l.flat.id);
    await choose($('#entry-subject'), 'Без');
    await submitDialog();
    expect(subjectsOf(l.state)).toEqual([null, null]);
  });

  it('opens an edited entry on «Розширена» when a subject sits elsewhere', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-300', f.flat],
          [f.groceries, f.uah.id, '300'],
        ],
        { kind: 'Spending', datetime: '2026-11-25T09:05:00Z' },
      ),
    ]);
    await edit(l.state);
    expect(selectedTab()).toBe('Розширена');
    expect(lineSubjects()).toEqual([l.flat.id, '']);
  });

  it('keeps a retired subject of the edited entry selectable, but not for a new entry', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-300'],
          [f.groceries, f.uah.id, '300', f.car],
        ],
        { kind: 'Spending', datetime: '2026-11-25T09:05:00Z' },
      ),
    ]);
    await edit(l.state);
    expect(selectedTab()).toBe('Витрата');
    expect(text(Array.from($<HTMLSelectElement>('#entry-subject').options))).toEqual([
      "Без об'єкта",
      'Квартира',
      'Депозит',
      'Авто (в архіві)',
    ]);
    expect($<HTMLSelectElement>('#entry-subject').value).toBe(l.car.id);
    await fill('#entry-amount', '350');
    await submitDialog();
    expect(l.state.entries[0]!.version).toBe(2);
    expect(subjectsOf(l.state)).toEqual([null, l.car.id]);
  });

  it("shows a subject that was retired meanwhile under «Об'єкт»", async () => {
    const l = ledger();
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Mono Black');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '300');
    await choose($('#entry-subject'), 'Квартира');
    l.state.subjects = l.state.subjects.map((s) =>
      s.id === l.flat.id ? { ...s, isActive: false } : s,
    );
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      "Цей об'єкт в архіві. Відновіть його або оберіть інший.",
    ]);
    expect(l.state.entries).toHaveLength(0);
  });
});
