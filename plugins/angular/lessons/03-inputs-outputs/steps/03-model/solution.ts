// ==== file: search-box.ts ====
import { Component, model } from '@angular/core';

@Component({
  selector: 'app-search-box',
  template: `
    <input [value]="query()" (input)="query.set($any($event.target).value)" />
    <button type="button" (click)="query.set('')">Clear</button>
  `,
})
export class SearchBox {
  readonly query = model('');
}

// ==== file: jobs-page.ts ====
import { Component, signal } from '@angular/core';
import { SearchBox } from './search-box';

@Component({
  selector: 'app-jobs-page',
  imports: [SearchBox],
  template: `
    <app-search-box [(query)]="q" />
    <button type="button" class="angular" (click)="q.set('angular')">Angular jobs</button>
    <p>Searching for: {{ q() }}</p>
  `,
})
export class JobsPage {
  readonly q = signal('');
}
