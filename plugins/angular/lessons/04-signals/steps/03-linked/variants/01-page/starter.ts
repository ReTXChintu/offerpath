import { Component, computed, effect, linkedSignal, signal } from '@angular/core';

@Component({
  selector: 'app-job-pages',
  template: `
    <p>Page {{ page() }}: {{ rows().join(', ') }}</p>
    <button type="button" (click)="page.set(page() + 1)">Next</button>
  `,
})
export class JobPages {
  readonly jobs = signal(['Angular Developer', 'React Developer', 'Vue Developer', 'QA Engineer']);
  readonly query = signal('');
  readonly page = signal(1);
  readonly rows = computed(() => {
    const found = this.jobs().filter((job) => job.toLowerCase().includes(this.query()));
    return found.slice((this.page() - 1) * 2, this.page() * 2);
  });

  constructor() {
    effect(() => {
      this.query();
      this.page.set(1);
    });
  }
}
