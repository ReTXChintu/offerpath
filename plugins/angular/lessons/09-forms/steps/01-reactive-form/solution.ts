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
    <form [formGroup]="form" (ngSubmit)="save()">
      <label>Email <input class="email" formControlName="email" /></label>
      @let email = form.controls.email;
      @if (email.touched && email.invalid) {
        <p class="error">
          {{ email.hasError('required') ? 'Enter your email' : 'This is not an email address' }}
        </p>
      }
      <label>Years of experience <input class="years" type="number" formControlName="years" /></label>
      <button>Apply</button>
    </form>
  `,
})
export class ApplyForm {
  private readonly fb = inject(NonNullableFormBuilder);
  readonly applied = output<Applicant>();

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    years: [0, [Validators.required, Validators.min(0)]],
  });

  save() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.applied.emit(this.form.getRawValue());
  }
}
