// ==== file: applications-store.ts ====
import { Service, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export type Status = 'applied' | 'interview' | 'offer';
export interface Application {
  id: number;
  company: string;
  status: Status;
}

@Service()
export class ApplicationsStore {
  private readonly http = inject(HttpClient);
  private readonly _applications = signal<Application[]>([]);
  private readonly _error = signal('');

  readonly applications = this._applications.asReadonly();
  readonly error = this._error.asReadonly();
  readonly counts = computed(() => {
    const counts: Record<Status, number> = { applied: 0, interview: 0, offer: 0 };
    for (const a of this._applications()) counts[a.status] += 1;
    return counts;
  });

  load() {
    this.http.get<Application[]>('/api/applications').subscribe({
      next: (applications) => this._applications.set(applications),
      error: () => this._error.set('Could not load the applications'),
    });
  }

  move(id: number, status: Status) {
    const before = this._applications().find((a) => a.id === id);
    if (!before) return;
    this._error.set('');
    this.setStatus(id, status);
    this.http.patch(`/api/applications/${id}`, { status }).subscribe({
      error: () => {
        this.setStatus(id, before.status);
        this._error.set(`Could not move ${before.company}`);
      },
    });
  }

  private setStatus(id: number, status: Status) {
    this._applications.update((list) => list.map((a) => (a.id === id ? { ...a, status } : a)));
  }
}

// ==== file: application-row.ts ====
import { Component, computed, inject, input } from '@angular/core';
import { Application, ApplicationsStore, Status } from './applications-store';

export const NEXT: Record<Status, Status | null> = {
  applied: 'interview',
  interview: 'offer',
  offer: null,
};

@Component({
  selector: 'app-application-row',
  template: `
    <span>{{ application().company }}: {{ application().status }}</span>
    @if (next(); as status) {
      <button type="button" (click)="store.move(application().id, status)">Move to {{ status }}</button>
    }
  `,
})
export class ApplicationRow {
  protected readonly store = inject(ApplicationsStore);
  readonly application = input.required<Application>();
  protected readonly next = computed(() => NEXT[this.application().status]);
}

// ==== file: board.ts ====
import { Component, inject } from '@angular/core';
import { ApplicationRow } from './application-row';
import { ApplicationsStore } from './applications-store';

@Component({
  selector: 'app-board',
  imports: [ApplicationRow],
  template: `
    @let c = store.counts();
    <p class="counts">applied {{ c.applied }}, interview {{ c.interview }}, offer {{ c.offer }}</p>
    @if (store.error()) {
      <p class="error">{{ store.error() }}</p>
    }
    @for (a of store.applications(); track a.id) {
      <app-application-row [application]="a" />
    }
  `,
})
export class Board {
  protected readonly store = inject(ApplicationsStore);

  constructor() {
    this.store.load();
  }
}
