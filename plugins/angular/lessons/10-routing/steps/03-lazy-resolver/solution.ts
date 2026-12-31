// ==== file: job-details.ts ====
import { Component, input } from '@angular/core';

export interface Job {
  id: number;
  title: string;
}

console.log('job-details.ts was loaded');

@Component({ selector: 'app-job-details', template: `<h1>{{ job().title }}</h1>` })
export class JobDetails {
  readonly job = input.required<Job>();
}

// ==== file: app.routes.ts ====
import { Component, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RedirectCommand, ResolveFn, Router, Routes } from '@angular/router';
import { catchError, of } from 'rxjs';
import type { Job } from './job-details';

@Component({ selector: 'app-job-list', template: `<h1>All jobs</h1>` })
export class JobList {}

@Component({ selector: 'app-not-found', template: `<h1>Not found</h1>` })
export class NotFound {}

export const jobResolver: ResolveFn<Job> = (route) => {
  const router = inject(Router);
  return inject(HttpClient)
    .get<Job>(`/api/jobs/${route.paramMap.get('id')}`)
    .pipe(catchError(() => of(new RedirectCommand(router.parseUrl('/not-found')))));
};

export const routes: Routes = [
  { path: '', component: JobList },
  {
    path: 'jobs/:id',
    loadComponent: () => import('./job-details').then((m) => m.JobDetails),
    resolve: { job: jobResolver },
  },
  { path: '**', component: NotFound },
];
