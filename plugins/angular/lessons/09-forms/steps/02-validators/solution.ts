import { Component, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  AsyncValidatorFn,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { catchError, map, of, switchMap, timer } from 'rxjs';

export const salaryRange: ValidatorFn = (group) =>
  group.get('min')?.value > group.get('max')?.value ? { range: true } : null;

export const emailFree =
  (http: HttpClient): AsyncValidatorFn =>
  (control) =>
    timer(400).pipe(
      switchMap(() => http.get<boolean>('/api/taken', { params: { email: control.value } })),
      map((taken) => (taken ? { taken: true } : null)),
      catchError(() => of(null)),
    );

@Component({
  selector: 'app-offer-form',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form">
      <input class="email" formControlName="email" />
      <input class="min" type="number" formControlName="min" />
      <input class="max" type="number" formControlName="max" />
      @if (form.controls.email.hasError('taken')) {
        <p class="taken">This address is taken</p>
      }
      @if (form.hasError('range')) {
        <p class="range">The minimum is above the maximum</p>
      }
      <button [disabled]="!form.valid">Send{{ form.pending ? ' (checking)' : '' }}</button>
    </form>
  `,
})
export class OfferForm {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly form = this.fb.group(
    {
      email: ['', [Validators.required, Validators.email], emailFree(this.http)],
      min: 10,
      max: 20,
    },
    { validators: salaryRange },
  );
}
