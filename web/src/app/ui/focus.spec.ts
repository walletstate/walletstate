import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ApplicationRef, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Button } from './button/button';
import { DialogLayout, Dialogs } from './dialog/dialog';

@Component({
  imports: [DialogLayout, Button],
  template: `
    <ws-dialog heading="Новий рахунок">
      <input id="name" />
      <button dialogActions wsButton="primary">Створити</button>
    </ws-dialog>
  `,
})
class TestDialog {}

@Component({
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger],
  template: `
    <button id="open-dialog" (click)="open()">Діалог</button>
    <button id="open-menu" [cdkMenuTriggerFor]="menu">Меню</button>
    <ng-template #menu>
      <div class="menu" cdkMenu>
        <button class="menu-item" cdkMenuItem>Перший</button>
        <button class="menu-item" cdkMenuItem>Другий</button>
      </div>
    </ng-template>
  `,
})
class Host {
  private readonly dialogs = inject(Dialogs);
  open(): void {
    this.dialogs.open(TestDialog);
  }
}

const settle = async () => {
  await TestBed.inject(ApplicationRef).whenStable();
  await new Promise((resolve) => setTimeout(resolve, 50));
};
const escape = () =>
  document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
  );

describe('dialog and menu focus', () => {
  let root: HTMLElement;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    root = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove()));

  it('dialog takes focus, traps it, closes on Escape and returns focus to the trigger', async () => {
    const trigger = root.querySelector<HTMLButtonElement>('#open-dialog')!;
    trigger.focus();
    trigger.click();
    await settle();
    const dialog = document.querySelector('.cdk-dialog-container')!;
    expect(dialog).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(
      dialog.querySelectorAll('.cdk-focus-trap-anchor').length +
        document.querySelectorAll('.cdk-focus-trap-anchor').length,
    ).toBeGreaterThan(0);
    escape();
    await settle();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('menu opens from the keyboard with focus inside and Escape returns focus to the trigger', async () => {
    const trigger = root.querySelector<HTMLButtonElement>('#open-menu')!;
    trigger.focus();
    trigger.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40, bubbles: true }),
    );
    await settle();
    const menu = document.querySelector('.menu')!;
    expect(menu).toBeTruthy();
    expect(menu.contains(document.activeElement)).toBe(true);
    escape();
    await settle();
    expect(document.querySelector('.menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
