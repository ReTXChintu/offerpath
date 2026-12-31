import { Component, signal } from '@angular/core';

interface Application {
  id: number;
  company: string;
  sent: string;
}

const load = (): Application[] => [
  { id: 1, company: 'Orbit', sent: '2026-11-02' },
  { id: 2, company: 'Gravity', sent: '2026-11-20' },
  { id: 3, company: 'Lumen', sent: '2026-12-04' },
];

@Component({
  selector: 'app-notes',
  template: `
    <button type="button" class="sort" (click)="newestFirst()">Newest first</button>
    <button type="button" class="refresh" (click)="refresh()">Refresh</button>
    @for (a of applications(); track $index) {
      <label>{{ a.company }} <input /></label>
    }
  `,
})
export class Notes {
  readonly applications = signal(load());

  newestFirst() {
    this.applications.update((list) => [...list].sort((a, b) => b.sent.localeCompare(a.sent)));
  }

  refresh() {
    this.applications.set(load());
  }
}
