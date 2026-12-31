import { Component, input, output, signal } from '@angular/core';

export interface Application {
  id: number;
  company: string;
}

@Component({
  selector: 'app-application-row',
  template: `
    <span class="company"></span>
    <button type="button">Archive</button>
  `,
})
export class ApplicationRow {}

@Component({
  selector: 'app-application-list',
  template: `
    @for (a of applications(); track a.id) {
      <p>{{ a.company }}</p>
    }
  `,
})
export class ApplicationList {
  readonly applications = signal<Application[]>([
    { id: 1, company: 'Orbit' },
    { id: 2, company: 'Gravity' },
    { id: 3, company: 'Lumen' },
  ]);
}
