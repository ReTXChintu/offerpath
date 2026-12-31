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
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import { Application, ApplicationsApi } from './applications-api';

@Component({
  selector: 'app-application-search',
  template: `
    <input placeholder="Company or role" />
    <p class="status"></p>
    <ul></ul>
  `,
})
export class ApplicationSearch {
  private readonly api = inject(ApplicationsApi);
}
