import { Component, input } from '@angular/core';

export interface Application {
  id: number;
  company: string;
  status: 'applied' | 'interview' | 'offer';
}

@Component({
  selector: 'app-applications',
  template: `
    <p>Loading…</p>
    <ul></ul>
  `,
})
export class Applications {
  readonly loading = input(false);
  readonly applications = input<Application[]>([]);
}
