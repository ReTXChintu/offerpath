import { Component, computed, input, output } from '@angular/core';

export interface Application {
  id: number;
  company: string;
  status: string;
}

@Component({
  selector: 'app-status-summary',
  template: `
    <h2>{{ status() }}: {{ matching().length }}</h2>
    @if (matching().length > 0) {
      <ul>
        @for (a of matching(); track a.id) {
          <li>
            <button type="button" (click)="opened.emit(a.id)">{{ a.company }}</button>
          </li>
        }
      </ul>
    } @else {
      <p>None yet</p>
    }
  `,
})
export class StatusSummary {
  readonly applications = input.required<Application[]>();
  readonly status = input('applied');
  readonly opened = output<number>();

  readonly matching = computed(() =>
    this.applications().filter((a) => a.status === this.status()),
  );
}
