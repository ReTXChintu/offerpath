import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-job-card',
  template: `
    <article [class.saved]="saved()">
      <h2>{{ title }}</h2>
      <button type="button" class="save" [attr.aria-pressed]="saved()" (click)="toggle()">
        {{ saved() ? 'Saved' : 'Save' }}
      </button>
      <button type="button" class="apply" [disabled]="!saved()">Apply</button>
    </article>
  `,
})
export class JobCard {
  readonly title = 'Frontend Engineer';
  readonly saved = signal(false);

  toggle() {
    this.saved.update((saved) => !saved);
  }
}
