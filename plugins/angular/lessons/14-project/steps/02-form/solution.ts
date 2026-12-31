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

const companyName = (control: AbstractControl<string>) =>
  control.value.trim().length >= 2 ? null : { company: true };

const upToToday = (control: AbstractControl<string>) => {
  const today = new Date().toISOString().slice(0, 10);
  return control.value && control.value <= today ? null : { sent: true };
};

@Component({
  selector: 'app-application-form',
  imports: [ReactiveFormsModule],
  template: `
    @let c = form.controls;
    <form [formGroup]="form" (ngSubmit)="save()">
      <label>Company <input class="company" formControlName="company" /></label>
      @if (c.company.touched && c.company.invalid) {
        <p class="company-error">Enter the company</p>
      }
      <label>Link <input class="link" formControlName="link" /></label>
      @if (c.link.touched && c.link.invalid) {
        <p class="link-error">Enter a link that starts with https://</p>
      }
      <label>Sent on <input class="sent" type="date" formControlName="sent" /></label>
      @if (c.sent.touched && c.sent.invalid) {
        <p class="sent-error">Enter a day up to today</p>
      }
      @if (serverError()) {
        <p class="server-error">{{ serverError() }}</p>
      }
      <button [disabled]="saving()">Add</button>
    </form>
  `,
})
export class ApplicationForm {
  private readonly fb = inject(NonNullableFormBuilder);
  readonly saving = input(false);
  readonly serverError = input('');
  readonly created = output<NewApplication>();

  protected readonly form = this.fb.group({
    company: ['', companyName],
    link: ['', [Validators.required, Validators.pattern(/^https:\/\/.+/)]],
    sent: ['', upToToday],
  });

  protected save() {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { company, link, sent } = this.form.getRawValue();
    this.created.emit({ company: company.trim(), link, sent });
  }
}
