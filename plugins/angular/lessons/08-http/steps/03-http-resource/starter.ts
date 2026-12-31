import { Component, effect, inject, input, signal } from '@angular/core';
import { HttpClient, httpResource } from '@angular/common/http';

export interface Job {
  id: number;
  title: string;
}

@Component({
  selector: 'app-job-details',
  template: `<h2>{{ job()?.title }}</h2>`,
})
export class JobDetails {
  private readonly http = inject(HttpClient);
  readonly jobId = input<number | null>(null);
  readonly job = signal<Job | null>(null);

  constructor() {
    effect(() => {
      this.http.get<Job>(`/api/jobs/${this.jobId()}`).subscribe((job) => this.job.set(job));
    });
  }
}
