import { Component, input } from '@angular/core';

export interface Application {
  id: number;
  company: string;
  status: 'applied' | 'interview' | 'offer';
}

@Component({
  selector: 'app-applications',
  template: `
    @if (loading()) {
      <p>Loading…</p>
    } @else {
      <ul>
        @for (a of applications(); track a.id; let i = $index) {
          <li>{{ i + 1 }}. {{ a.company }}: {{ a.status }}</li>
        } @empty {
          <li>No applications yet</li>
        }
      </ul>
    }
  `,
})
export class Applications {
  readonly loading = input(false);
  readonly applications = input<Application[]>([]);
}
