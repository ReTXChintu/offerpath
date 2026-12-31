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

describe('SkillRating', () => {
  it('starts at 0', async () => {
    const fixture = TestBed.createComponent(SkillRating, {
      bindings: [inputBinding('skill', () => 'Angular')],
    });
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('0 of 5');
  });
});
