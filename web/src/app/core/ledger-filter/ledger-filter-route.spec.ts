import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { TagUrlSerializer } from '../tags/tag-url';
import { UrlSerializer } from '@angular/router';
import { LedgerFilterRoute } from './ledger-filter-route';

@Component({ template: '', providers: [LedgerFilterRoute] })
class Screen {
  readonly route = inject(LedgerFilterRoute);
}

describe('LedgerFilterRoute', () => {
  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'entries', component: Screen }]),
        { provide: UrlSerializer, useClass: TagUrlSerializer },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const screen = await harness.navigateByUrl(url, Screen);
    return { harness, screen, router: TestBed.inject(Router) };
  };
  const settle = async (harness: RouterTestingHarness) => {
    await harness.fixture.whenStable();
    harness.detectChanges();
    await harness.fixture.whenStable();
  };

  it('reads every value of repeated keys', async () => {
    const { screen } = await open('/entries?account=11&account=12&tag=trip=lviv&tag=owner');
    expect(screen.route.filter().accounts).toEqual(['11', '12']);
    expect(screen.route.filter().tags).toEqual([
      { key: 'trip', value: 'lviv' },
      { key: 'owner', value: null },
    ]);
  });

  it('drops invalid parameters from the address and keeps the rest', async () => {
    const { harness, screen, router } = await open('/entries?period=next-decade&kind=Spending');
    await settle(harness);
    expect(router.url).toBe('/entries?kind=Spending');
    expect(screen.route.filter().kinds).toEqual(['Spending']);
  });

  it('writes changes next to other parameters of the address', async () => {
    const { harness, screen, router } = await open('/entries?other=1&account=11');
    screen.route.set({ ...screen.route.filter(), period: 'this-month', accounts: [] });
    await settle(harness);
    expect(router.url).toBe('/entries?other=1&period=this-month');
  });

  it('removes one value of a chip and leaves the others', async () => {
    const { harness, screen, router } = await open('/entries?account=11&account=12&tag=a=b&tag=c');
    screen.route.remove('account:11');
    await settle(harness);
    screen.route.remove('tag:a=b');
    await settle(harness);
    expect(router.url).toBe('/entries?account=12&tag=c');
  });

  it('adds a tag to the ones on and resets', async () => {
    const { harness, screen, router } = await open('/entries?tag=a=b&kind=Income');
    screen.route.addTag({ key: 'trip', value: 'lviv' });
    await settle(harness);
    expect(router.url).toBe('/entries?tag=a=b&tag=trip=lviv&kind=Income');
    screen.route.reset();
    await settle(harness);
    expect(router.url).toBe('/entries');
  });
});
