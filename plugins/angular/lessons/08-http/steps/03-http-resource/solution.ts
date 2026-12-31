import { Component, input } from '@angular/core';
import { httpResource } from '@angular/common/http';

export interface Job {
  id: number;
  title: string;
}

@Component({
  selector: 'app-job-details',
  template: `
    @if (jobId() === null) {
      <p>Pick a job</p>
    } @else if (job.isLoading()) {
      <p>Loading…</p>
    } @else if (job.error()) {
      <p>Not available</p>
      <button type="button" (click)="job.reload()">Retry</button>
    } @else if (job.hasValue()) {
      <h2>{{ job.value().title }}</h2>
    }
  `,
})
export class JobDetails {
  readonly jobId = input<number | null>(null);
  readonly job = httpResource<Job>(() => {
    const id = this.jobId();
    return id === null ? undefined : `/api/jobs/${id}`;
  });
}
