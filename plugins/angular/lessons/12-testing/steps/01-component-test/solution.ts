// ==== file: skill-rating.ts ====
import { Component, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-skill-rating',
  template: `
    <p>{{ skill() }}: {{ rating() }} of 5</p>
    <button type="button" class="minus" (click)="change(-1)">−</button>
    <button type="button" class="plus" (click)="change(1)">+</button>
  `,
})
export class SkillRating {
  readonly skill = input.required<string>();
  readonly rated = output<number>();
  readonly rating = signal(0);

  change(by: number) {
    const next = Math.min(5, Math.max(0, this.rating() + by));
    this.rating.set(next);
    this.rated.emit(next);
  }
}

// ==== file: skill-rating.spec.ts ====
import { inputBinding, outputBinding } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { SkillRating } from './skill-rating';

async function setup() {
  const rated = vi.fn();
  const fixture = TestBed.createComponent(SkillRating, {
    bindings: [inputBinding('skill', () => 'Angular'), outputBinding('rated', rated)],
  });
  await fixture.whenStable();
  const page: HTMLElement = fixture.nativeElement;
  return {
    rated,
    text: () => page.querySelector('p')!.textContent,
    click: async (button: string, times = 1) => {
      for (let i = 0; i < times; i++) page.querySelector<HTMLElement>(button)!.click();
      await fixture.whenStable();
    },
  };
}

describe('SkillRating', () => {
  it('starts at 0 and names the skill', async () => {
    const { text } = await setup();
    expect(text()).toBe('Angular: 0 of 5');
  });

  it('shows and reports the new rating', async () => {
    const { text, click, rated } = await setup();
    await click('.plus', 2);
    expect(text()).toContain('2 of 5');
    expect(rated).toHaveBeenLastCalledWith(2);
  });

  it('stays between 0 and 5', async () => {
    const { text, click } = await setup();
    await click('.plus', 7);
    expect(text()).toContain('5 of 5');
    await click('.minus', 7);
    expect(text()).toContain('0 of 5');
  });
});
