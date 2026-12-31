import { Component, InjectionToken, computed, inject, input } from '@angular/core';

const DAY = 24 * 60 * 60 * 1000;

export const NOW = new InjectionToken<() => number>('NOW', { factory: () => () => Date.now() });
export const WARN_DAYS = new InjectionToken<number>('WARN_DAYS', { factory: () => 3 });

@Component({
  selector: 'app-deadline-badge',
  template: `<span>{{ urgent() ? 'urgent' : 'ok' }}</span>`,
})
export class DeadlineBadge {
  private readonly now = inject(NOW);
  private readonly warnDays = inject(WARN_DAYS);
  /** A date like 2027-01-15. */
  readonly deadline = input.required<string>();
  readonly urgent = computed(
    () => Date.parse(this.deadline()) - this.now() <= this.warnDays * DAY,
  );
}
