import { Component, Pipe, PipeTransform, signal } from '@angular/core';

export const stats = { calls: 0 };

/** Whole days between two dates like 2026-12-31. */
function daysBetween(from: string, to: string): number {
  stats.calls += 1;
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

@Pipe({ name: 'since' })
export class Since implements PipeTransform {
  transform(date: string, today: string): string {
    const days = daysBetween(date, today);
    if (days === 0) return 'today';
    return days === 1 ? 'yesterday' : `${days} days ago`;
  }
}

@Component({
  selector: 'app-sent-list',
  imports: [Since],
  template: `
    <input (input)="note.set($any($event.target).value)" />
    <p>{{ note() }}</p>
    @for (a of applications(); track a.company) {
      <li>{{ a.company }}: {{ a.sent | since: today }}</li>
    }
  `,
})
export class SentList {
  readonly today = '2026-12-31';
  readonly note = signal('');
  readonly applications = signal([
    { company: 'Orbit', sent: '2026-12-31' },
    { company: 'Gravity', sent: '2026-12-30' },
    { company: 'Lumen', sent: '2026-12-26' },
  ]);
}
