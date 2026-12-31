// ==== file: saved-jobs.ts ====
import { Service, computed, signal } from '@angular/core';

@Service()
export class SavedJobs {
  toggle(id: number) {}
}

// ==== file: save-button.ts ====
import { Component, computed, inject, input } from '@angular/core';
import { SavedJobs } from './saved-jobs';

@Component({
  selector: 'app-save-button',
  template: `<button type="button">Save</button>`,
})
export class SaveButton {
  readonly jobId = input.required<number>();
}

// ==== file: header-badge.ts ====
import { Component, inject } from '@angular/core';
import { SavedJobs } from './saved-jobs';

@Component({
  selector: 'app-header-badge',
  template: `<span class="badge">0</span>`,
})
export class HeaderBadge {}
