import type { ZoneList } from '../../api/generated';
import { fakeState } from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { FallbackZone, supportedZone } from './zones';
import { filterZones, utcOffset } from './zone-offset';

const list: ZoneList = {
  zones: ['Etc/UTC', 'Europe/Kyiv', 'America/New_York'],
  links: { 'Europe/Kiev': 'Europe/Kyiv', UTC: 'Etc/UTC' },
};

describe('the zone of a new wallet', () => {
  it('is the browser zone when it is supported', () => {
    expect(supportedZone('Europe/Kyiv', list)).toBe('Europe/Kyiv');
  });

  it('is the supported zone a link points to', () => {
    expect(supportedZone('Europe/Kiev', list)).toBe('Europe/Kyiv');
    expect(supportedZone('UTC', list)).toBe('Etc/UTC');
  });

  it('is Etc/UTC when the browser zone is neither', () => {
    expect(supportedZone('Mars/Base', list)).toBe(FallbackZone);
  });
});

describe('new wallets get the browser zone', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    cleanUp();
  });

  const browserIn = (zone: string) =>
    vi
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ timeZone: zone } as Intl.ResolvedDateTimeFormatOptions);

  const createFirstWallet = async (zone: string) => {
    const state = fakeState();
    browserIn(zone);
    await startApp(state, '/home');
    type(document.querySelector<HTMLInputElement>('#wallet-name')!, 'Домашній');
    document.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    return state;
  };

  it('maps the old name of a zone to its supported one', async () => {
    expect((await createFirstWallet('Europe/Kiev')).createdZones).toEqual(['Europe/Kyiv']);
  });

  it('keeps a supported zone', async () => {
    expect((await createFirstWallet('Europe/Warsaw')).createdZones).toEqual(['Europe/Warsaw']);
  });

  it('falls back to Etc/UTC for a zone the server does not know', async () => {
    expect((await createFirstWallet('Pacific/Chatham')).createdZones).toEqual(['Etc/UTC']);
  });
});

describe('zone offsets', () => {
  it('writes the offset of a zone at an instant', () => {
    const winter = new Date('2026-01-15T12:00:00Z');
    const summer = new Date('2026-07-15T12:00:00Z');
    expect(utcOffset('Europe/Kyiv', winter)).toBe('UTC+02:00');
    expect(utcOffset('Europe/Kyiv', summer)).toBe('UTC+03:00');
    expect(utcOffset('Etc/UTC', winter)).toBe('UTC+00:00');
    expect(utcOffset('America/New_York', winter)).toBe('UTC-05:00');
    expect(utcOffset('Asia/Kolkata', winter)).toBe('UTC+05:30');
  });

  it('filters zones by the typed text, underscores read as spaces', () => {
    const zones = ['Europe/Kyiv', 'Europe/Lisbon', 'America/New_York'];
    const offsets = new Map([
      ['Europe/Kyiv', 'UTC+02:00'],
      ['Europe/Lisbon', 'UTC+00:00'],
      ['America/New_York', 'UTC-05:00'],
    ]);
    expect(filterZones(zones, offsets, 'euro')).toEqual(['Europe/Kyiv', 'Europe/Lisbon']);
    expect(filterZones(zones, offsets, 'new york')).toEqual(['America/New_York']);
    expect(filterZones(zones, offsets, '+02')).toEqual(['Europe/Kyiv']);
    expect(filterZones(zones, offsets, '  ')).toEqual(zones);
  });
});
