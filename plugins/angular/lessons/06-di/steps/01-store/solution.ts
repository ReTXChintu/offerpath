// ==== file: saved-jobs.ts ====
import { Service, computed, signal } from '@angular/core';

@Service()
export class SavedJobs {
  private readonly _ids = signal<number[]>([]);
  readonly ids = this._ids.asReadonly();
  readonly count = computed(() => this._ids().length);

  toggle(id: number) {
    this._ids.update((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  }
}

// ==== file: save-button.ts ====
import { Component, computed, inject, input } from '@angular/core';
import { SavedJobs } from './saved-jobs';

@Component({
  selector: 'app-save-button',
  template: `
    <button type="button" (click)="savedJobs.toggle(jobId())">{{ saved() ? 'Saved' : 'Save' }}</button>
  `,
})
export class SaveButton {
  protected readonly savedJobs = inject(SavedJobs);
  readonly jobId = input.required<number>();
  readonly saved = computed(() => this.savedJobs.ids().includes(this.jobId()));
}

// ==== file: header-badge.ts ====
import { Component, inject } from '@angular/core';
import { SavedJobs } from './saved-jobs';

@Component({
  selector: 'app-header-badge',
  template: `<span class="badge">{{ savedJobs.count() }}</span>`,
})
export class HeaderBadge {
  protected readonly savedJobs = inject(SavedJobs);
}
