import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, catchError, map, of, startWith, switchMap } from 'rxjs';

export interface Job {
  id: number;
  title: string;
}
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; jobs: Job[] };

@Component({
  selector: 'app-job-list',
  template: `
    <button type="button" (click)="refresh$.next()">Refresh</button>
    @let s = state();
    @switch (s.kind) {
      @case ('loading') {
        <p>Loading…</p>
      }
      @case ('error') {
        <p>Could not load the jobs</p>
      }
      @case ('ready') {
        @for (job of s.jobs; track job.id) {
          <li>{{ job.title }}</li>
        }
      }
    }
  `,
})
export class JobList {
  private readonly http = inject(HttpClient);
  readonly refresh$ = new BehaviorSubject<void>(undefined);

  readonly state = toSignal(
    this.refresh$.pipe(
      switchMap(() =>
        this.http.get<Job[]>('/api/jobs').pipe(
          map((jobs): State => ({ kind: 'ready', jobs })),
          catchError(() => of<State>({ kind: 'error' })),
          startWith<State>({ kind: 'loading' }),
        ),
      ),
    ),
    { initialValue: { kind: 'loading' } as State },
  );
}
