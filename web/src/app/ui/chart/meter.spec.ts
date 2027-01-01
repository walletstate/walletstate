import { TestBed } from '@angular/core/testing';

import { Meter, meterShape } from './meter';

async function draw(inputs: {
  value: number | null;
  text: string | null;
  goal?: number;
  state?: 'met' | 'missed';
}): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Meter);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Meter', () => {
  it('Meter above a hundred', async () => {
    const el = await draw({ value: 134, text: '134 %' });
    const shape = meterShape(134, null);
    expect(shape.value).toBe(shape.track);
    // 100 of 134 is about three quarters of the half circle.
    const turn = (Math.PI * 100) / 134;
    expect(shape.hundred).toMatchObject({
      left: `${((100 - 97 * Math.cos(turn)) / 2).toFixed(1)}%`,
      end: true,
    });
    expect(turn / Math.PI).toBeCloseTo(0.746, 3);
    expect(el.querySelector('.meter-mark')!.textContent).toBe('100 %');
    expect(el.querySelector('.meter-hundred')).not.toBeNull();
    expect(el.querySelector('.meter-drawing')!.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.meter-percent')!.textContent!.trim()).toBe('134 %');
  });

  it('runs from 0 to 100 %, with a mark at the goal and none at 100', () => {
    const shape = meterShape(50, 80);
    expect(shape.track).toBe('M20.00 100.00A80 80 0 0 1 180.00 100.00');
    expect(shape.value).toBe('M20.00 100.00A80 80 0 0 1 100.00 20.00');
    expect(shape.goal).not.toBeNull();
    expect(shape.hundred).toBeNull();
  });

  it('runs to the goal when that is the largest', () => {
    const shape = meterShape(150, 200);
    expect(shape.value).not.toBe(shape.track);
    expect(shape.hundred).toMatchObject({ left: '50.0%', end: false });
  });

  it('is empty without a percentage', async () => {
    const el = await draw({ value: null, text: null });
    expect(el.querySelector('.meter-value')).toBeNull();
    expect(el.querySelector('.meter-percent .is-none')!.textContent).toBe('—');
  });

  it('takes the colour of its state', async () => {
    const el = await draw({ value: 90, text: '90 %', goal: 80, state: 'missed' });
    expect(el.classList).toContain('is-missed');
    expect(el.querySelector('.meter-goal')).not.toBeNull();
  });
});
