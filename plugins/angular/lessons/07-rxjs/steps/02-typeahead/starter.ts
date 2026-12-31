import { Component, Service, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { Subject, debounceTime, distinctUntilChanged, switchMap } from 'rxjs';

export interface Job {
  id: number;
  title: string;
}

@Service()
export class JobsApi {
  private readonly http = inject(HttpClient);

  search(q: string) {
    return this.http.get<Job[]>('/api/jobs', { params: { q } });
  }
}

@Component({
  selector: 'app-job-search',
  template: `
    <input (input)="search($any($event.target).value)" />
    <ul>
      @for (job of results(); track job.id) {
        <li>{{ job.title }}</li>
      }
    </ul>
  `,
})
export class JobSearch {
  private readonly api = inject(JobsApi);
  readonly results = signal<Job[]>([]);

  search(q: string) {
    this.api.search(q).subscribe((jobs) => this.results.set(jobs));
  }
}
