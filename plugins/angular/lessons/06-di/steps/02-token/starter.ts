import { Component, InjectionToken, computed, inject, input } from '@angular/core';

const DAY = 24 * 60 * 60 * 1000;

@Component({
  selector: 'app-deadline-badge',
  template: `<span>{{ urgent() ? 'urgent' : 'ok' }}</span>`,
})
export class DeadlineBadge {
  /** A date like 2027-01-15. */
  readonly deadline = input.required<string>();
  readonly urgent = computed(() => Date.parse(this.deadline()) - Date.now() <= 3 * DAY);
}
