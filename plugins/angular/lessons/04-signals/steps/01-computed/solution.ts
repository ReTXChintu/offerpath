import { Component, computed, signal } from '@angular/core';

export interface Job {
  id: number;
  title: string;
}

export const stats = { calls: 0 };

function filterJobs(jobs: Job[], query: string): Job[] {
  stats.calls += 1;
  return jobs.filter((job) => job.title.toLowerCase().includes(query.toLowerCase()));
}

@Component({
  selector: 'app-job-search',
  template: `
    <input class="query" [value]="query()" (input)="query.set($any($event.target).value)" />
    <input class="note" [value]="note()" (input)="note.set($any($event.target).value)" />
    <p>{{ visible().length }} jobs. {{ note() }}</p>
    <ul>
      @for (job of visible(); track job.id) {
        <li>{{ job.title }}</li>
      }
    </ul>
  `,
})
export class JobSearch {
  readonly query = signal('');
  readonly note = signal('');
  readonly jobs = signal<Job[]>([
    { id: 1, title: 'Angular Developer' },
    { id: 2, title: 'React Developer' },
    { id: 3, title: 'Data Engineer' },
  ]);

  readonly visible = computed(() => filterJobs(this.jobs(), this.query()));
}
