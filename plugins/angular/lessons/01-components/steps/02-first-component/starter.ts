import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-job-card',
  template: `
    <article>
      <h2>{{ title }}</h2>
      <button type="button" class="save">Save</button>
      <button type="button" class="apply">Apply</button>
    </article>
  `,
})
export class JobCard {
  readonly title = 'Frontend Engineer';
}
