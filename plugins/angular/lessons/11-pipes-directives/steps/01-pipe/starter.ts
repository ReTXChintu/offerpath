import { Component, Pipe, PipeTransform, signal } from '@angular/core';

export const stats = { calls: 0 };

/** Whole days between two dates like 2026-12-31. */
function daysBetween(from: string, to: string): number {
  stats.calls += 1;
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

@Component({
  selector: 'app-sent-list',
  template: `
    <input (input)="note.set($any($event.target).value)" />
    <p>{{ note() }}</p>
    @for (a of applications(); track a.company) {
      <li>{{ a.company }}: {{ age(a.sent) }}</li>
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

  age(sent: string) {
    return `${daysBetween(sent, this.today)} days ago`;
  }
}
