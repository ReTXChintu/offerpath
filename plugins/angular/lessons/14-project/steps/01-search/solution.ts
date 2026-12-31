// ==== file: applications-api.ts ====
import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

export interface Application {
  id: number;
  company: string;
  role: string;
}

@Service()
export class ApplicationsApi {
  private readonly http = inject(HttpClient);

  search(q: string) {
    return this.http.get<Application[]>('/api/applications', { params: { q } });
  }
}

// ==== file: application-search.ts ====
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import { Application, ApplicationsApi } from './applications-api';

type State =
  | { kind: 'searching' }
  | { kind: 'failed' }
  | { kind: 'ready'; applications: Application[] };

@Component({
  selector: 'app-application-search',
  template: `
    <input placeholder="Company or role" (input)="typed.next($any($event.target).value)" />
    <p class="status">{{ status() }}</p>
    @let s = state();
    @if (s.kind === 'ready') {
      <ul>
        @for (a of s.applications; track a.id) {
          <li>{{ a.company }}: {{ a.role }}</li>
        }
      </ul>
    }
  `,
})
export class ApplicationSearch {
  private readonly api = inject(ApplicationsApi);
  protected readonly typed = new Subject<string>();

  protected readonly state = toSignal(
    this.typed.pipe(
      debounceTime(250),
      startWith(''),
      distinctUntilChanged(),
      switchMap((q) =>
        this.api.search(q).pipe(
          map((applications): State => ({ kind: 'ready', applications })),
          catchError(() => of<State>({ kind: 'failed' })),
          startWith<State>({ kind: 'searching' }),
        ),
      ),
    ),
    { initialValue: { kind: 'searching' } as State },
  );

  protected readonly status = computed(() => {
    const s = this.state();
    if (s.kind === 'searching') return 'Searching…';
    if (s.kind === 'failed') return 'The search failed';
    const n = s.applications.length;
    return n ? `${n} application${n === 1 ? '' : 's'}` : 'Nothing found';
  });
}
