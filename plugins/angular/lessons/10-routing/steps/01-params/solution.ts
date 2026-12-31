import { Component, computed, input, numberAttribute } from '@angular/core';
import { RouterLink, Routes } from '@angular/router';

const JOBS = ['Angular Developer', 'QA Engineer', 'Tech Lead'];

@Component({
  selector: 'app-job-page',
  imports: [RouterLink],
  template: `
    <h1>{{ title() }}</h1>
    <a [routerLink]="['/jobs', next()]">Next job</a>
  `,
})
export class JobPage {
  readonly id = input.required({ transform: numberAttribute });
  readonly title = computed(() => JOBS[this.id()]);
  readonly next = computed(() => (this.id() + 1) % JOBS.length);
}

export const routes: Routes = [{ path: 'jobs/:id', component: JobPage }];
