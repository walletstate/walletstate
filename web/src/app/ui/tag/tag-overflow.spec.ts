import { OverlayContainer } from '@angular/cdk/overlay';
import { Component, ElementRef, inject, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { TagOverflow } from './tag-overflow';
import { TagOverflowScope } from './tag-overflow-scope';

const tags = [
  { key: 'bank', value: 'monobank' },
  { key: 'mono-account', value: 'sample-account-0001bl' },
  { key: 'owner', value: 'A' },
];

@Component({
  selector: 'ws-overflow-host',
  imports: [TagOverflow],
  providers: [TagOverflowScope],
  template: `<ws-tag-overflow [tags]="tags" (apply)="applied.push($event.key)" />`,
})
class Host {
  readonly tags = tags;
  readonly clicks = signal(0);
  readonly applied: string[] = [];

  constructor() {
    // what a row does when it is clicked
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener('click', () =>
      this.clicks.set(this.clicks() + 1),
    );
  }
}

/** jsdom has no layout: the box is `room.width` px wide and every tag 60 px, the «+N» chip 30. */
const room = { width: 150 };
const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeLayout(): void {
  room.width = 150;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => room.width);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains('tag-slot')) return 60;
    if (this.classList.contains('tag-more')) return 30;
    return 0;
  });
}

describe('ws-tag-overflow', () => {
  let fixture: ComponentFixture<Host>;
  const chip = () => document.querySelector<HTMLButtonElement>('.tag-more');
  const hiddenSlots = () => document.querySelectorAll('.tag-slot.is-hidden').length;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const tabular = async (width: number) => {
    fixture.debugElement.injector.get(TagOverflowScope).resized(width);
    await settle();
  };

  beforeEach(async () => {
    fakeLayout();
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    await settle();
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    TestBed.inject(OverlayContainer).ngOnDestroy();
    vi.restoreAllMocks();
  });

  it('shows every tag and no «+N» while the list is not tabular', () => {
    expect(chip()).toBeNull();
    expect(hiddenSlots()).toBe(0);
  });

  it('shows the whole tags that fit and counts the rest', async () => {
    await tabular(1000);
    expect(hiddenSlots()).toBe(2);
    expect(chip()!.textContent!.trim()).toBe('+2');
    expect(chip()!.getAttribute('aria-label')).toContain(
      'mono-account=sample-account-0001bl, owner=A',
    );
  });

  it('shows every tag again when the list gets narrow', async () => {
    await tabular(1000);
    await tabular(700);
    expect(chip()).toBeNull();
    expect(hiddenSlots()).toBe(0);
  });

  it('opens the popover with every tag on focus and closes it on Escape', async () => {
    await tabular(1000);
    chip()!.dispatchEvent(new FocusEvent('focus'));
    await settle();
    const pop = document.querySelector('.cdk-overlay-container .tag-pop')!;
    expect(pop.querySelectorAll('.tag')).toHaveLength(3);
    chip()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(document.querySelector('.cdk-overlay-container .tag-pop')).toBeNull();
  });

  it('opens the popover on hover', async () => {
    await tabular(1000);
    chip()!.dispatchEvent(new MouseEvent('mouseenter'));
    await settle();
    expect(document.querySelector('.cdk-overlay-container .tag-pop')).not.toBeNull();
    chip()!.dispatchEvent(new MouseEvent('mouseleave'));
    await later(250);
    await settle();
    expect(document.querySelector('.cdk-overlay-container .tag-pop')).toBeNull();
  });

  it('keeps the popover open while the pointer moves from «+N» onto it, and closes it when it leaves', async () => {
    await tabular(1000);
    chip()!.dispatchEvent(new MouseEvent('mouseenter'));
    await settle();
    chip()!.dispatchEvent(new MouseEvent('mouseleave'));
    document.querySelector('.tag-pop')!.dispatchEvent(new MouseEvent('mouseenter'));
    await later(250);
    await settle();
    expect(document.querySelector('.tag-pop')).not.toBeNull();
    document.querySelector('.tag-pop')!.dispatchEvent(new MouseEvent('mouseleave'));
    await later(250);
    await settle();
    expect(document.querySelector('.tag-pop')).toBeNull();
  });

  it('closes on Escape pressed anywhere in the document while it is open, and describes «+N» by it', async () => {
    await tabular(1000);
    chip()!.dispatchEvent(new MouseEvent('mouseenter'));
    await settle();
    const pop = document.querySelector('.tag-pop')!;
    expect(chip()!.getAttribute('aria-describedby')).toBe(pop.id);
    expect(chip()!.hasAttribute('aria-haspopup')).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(document.querySelector('.tag-pop')).toBeNull();
    expect(chip()!.hasAttribute('aria-describedby')).toBe(false);
  });

  it('makes the tags that are not shown inert', async () => {
    await tabular(1000);
    const slots = [...document.querySelectorAll('.tag-slot')];
    expect(slots.map((s) => s.hasAttribute('inert'))).toEqual([false, true, true]);
  });

  it('gives tags back when the room grows after the first measure', async () => {
    await tabular(1000);
    expect(hiddenSlots()).toBe(2);
    room.width = 400;
    await tabular(1000);
    await later(40);
    await settle();
    expect(hiddenSlots()).toBe(0);
    expect(chip()).toBeNull();
  });

  it('measures again when the box changes size although the list does not', async () => {
    const callbacks: ResizeObserverCallback[] = [];
    const observed: Element[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          callbacks.push(cb);
        }
        observe(el: Element) {
          observed.push(el);
        }
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.stubGlobal('CSS', { supports: () => true });
    fixture.nativeElement.classList.add('page-list');
    const scope = fixture.debugElement.injector.get(TagOverflowScope);
    scope.observe(fixture.nativeElement);
    await settle();
    const box = document.querySelector('.tag-overflow')!;
    expect(observed).toContain(box);
    await tabular(1000);
    expect(hiddenSlots()).toBe(2);
    room.width = 400;
    callbacks[0]!([{ target: box } as unknown as ResizeObserverEntry], {} as ResizeObserver);
    await later(40);
    await settle();
    expect(hiddenSlots()).toBe(0);
    vi.unstubAllGlobals();
  });

  it('does not activate the row when «+N» is clicked', async () => {
    await tabular(1000);
    chip()!.click();
    await settle();
    expect(fixture.componentInstance.clicks()).toBe(0);
  });

  it('is tabular only in a list on a list page, and only where subgrid is supported', async () => {
    const scope = fixture.debugElement.injector.get(TagOverflowScope);
    vi.stubGlobal('CSS', { supports: () => true });
    scope.observe(fixture.nativeElement);
    scope.resized(1000);
    expect(scope.tabular()).toBe(false);
    fixture.nativeElement.classList.add('page-list');
    scope.observe(fixture.nativeElement);
    scope.resized(1000);
    expect(scope.tabular()).toBe(true);
    vi.stubGlobal('CSS', { supports: () => false });
    scope.observe(fixture.nativeElement);
    scope.resized(1000);
    expect(scope.tabular()).toBe(false);
    vi.unstubAllGlobals();
  });
});
