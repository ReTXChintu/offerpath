import { Component, input, output, signal } from '@angular/core';

export interface Application {
  id: number;
  company: string;
}

@Component({
  selector: 'app-application-row',
  template: `
    <span class="company">{{ application().company }}</span>
    <button type="button" (click)="archived.emit(application().id)">Archive</button>
  `,
})
export class ApplicationRow {
  readonly application = input.required<Application>();
  readonly archived = output<number>();
}

@Component({
  selector: 'app-application-list',
  imports: [ApplicationRow],
  template: `
    @for (a of applications(); track a.id) {
      <app-application-row [application]="a" (archived)="remove($event)" />
    }
  `,
})
export class ApplicationList {
  readonly applications = signal<Application[]>([
    { id: 1, company: 'Orbit' },
    { id: 2, company: 'Gravity' },
    { id: 3, company: 'Lumen' },
  ]);

  remove(id: number) {
    this.applications.update((list) => list.filter((a) => a.id !== id));
  }
}
