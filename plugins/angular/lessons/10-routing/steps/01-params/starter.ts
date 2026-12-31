import { Component, computed, inject, input, numberAttribute } from '@angular/core';
import { ActivatedRoute, RouterLink, Routes } from '@angular/router';

const JOBS = ['Angular Developer', 'QA Engineer', 'Tech Lead'];

@Component({
  selector: 'app-job-page',
  imports: [RouterLink],
  template: `
    <h1>{{ title }}</h1>
    <a [routerLink]="['/jobs', next]">Next job</a>
  `,
})
export class JobPage {
  private readonly route = inject(ActivatedRoute);
  readonly id = Number(this.route.snapshot.paramMap.get('id'));
  readonly title = JOBS[this.id];
  readonly next = (this.id + 1) % JOBS.length;
}

export const routes: Routes = [{ path: 'jobs/:id', component: JobPage }];
