import { Component, inject, input, output } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

export interface NewApplication {
  company: string;
  link: string;
  /** A day like 2026-12-31. */
  sent: string;
}

@Component({
  selector: 'app-application-form',
  imports: [ReactiveFormsModule],
  template: `
    <form>
      <label>Company <input class="company" /></label>
      <label>Link <input class="link" /></label>
      <label>Sent on <input class="sent" type="date" /></label>
      <button>Add</button>
    </form>
  `,
})
export class ApplicationForm {
  readonly saving = input(false);
  readonly serverError = input('');
  readonly created = output<NewApplication>();
}
