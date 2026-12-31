import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';

export interface Company {
  name: string;
  city: string;
  jobs: number;
}

@Component({
  selector: 'app-company-page',
  imports: [AsyncPipe],
  template: `
    @if (company$ | async) {
      <h1>{{ (company$ | async)?.name }}</h1>
      <p>{{ (company$ | async)?.city }}: {{ (company$ | async)?.jobs }} jobs</p>
    } @else {
      <p>Loading…</p>
    }
  `,
})
export class CompanyPage {
  readonly company$ = inject(HttpClient).get<Company>('/api/companies/orbit');
}
