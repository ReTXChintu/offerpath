import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';

export interface Company {
  name: string;
  city: string;
  jobs: number;
}

@Component({
  selector: 'app-company-page',
  template: `
    @if (company(); as c) {
      <h1>{{ c.name }}</h1>
      <p>{{ c.city }}: {{ c.jobs }} jobs</p>
    } @else {
      <p>Loading…</p>
    }
  `,
})
export class CompanyPage {
  readonly company = toSignal(inject(HttpClient).get<Company>('/api/companies/orbit'));
}
