import { Component, inject, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

export interface Applicant {
  email: string;
  years: number;
}

@Component({
  selector: 'app-apply-form',
  imports: [ReactiveFormsModule],
  template: `
    <form>
      <label>Email <input class="email" /></label>
      <label>Years of experience <input class="years" type="number" /></label>
      <button>Apply</button>
    </form>
  `,
})
export class ApplyForm {
  readonly applied = output<Applicant>();
}
