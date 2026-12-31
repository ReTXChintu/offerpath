---
id: forms
title: "FormGroup, validators and the signal form"
order: 9
minutes: 22
interviewWeight: 3
topics: [angular, angular reactive forms, angular form validation, angular template-driven forms, angular typed forms, angular signal forms]
---

## step reactive-form
title: A typed reactive form
kind: code
lang: typescript
check: script
minutes: 8

### concept
Angular has three ways to build a form:

| | Where the form is described | Meet it |
|---|---|---|
| **Template-driven** | in the template: `<input name="email" [(ngModel)]="email" required>` | small and old forms |
| **Reactive** | in the class: `FormGroup`, `FormControl` | most company code |
| **Signal forms** | in the class, over a signal with the data | new code since version 22 |

A reactive form:

```ts
private readonly fb = inject(NonNullableFormBuilder);

readonly form = this.fb.group({
  name: ['', [Validators.required, Validators.maxLength(80)]],
  seats: [1, Validators.min(1)],
});
```

```html
<form [formGroup]="form" (ngSubmit)="save()">
  <input formControlName="name" />
  @if (form.controls.name.touched && form.controls.name.hasError('required')) {
    <p>Enter a name.</p>
  }
</form>
```

- `ReactiveFormsModule` goes into the component's `imports`.
- Forms are **typed** since version 14: `form.controls.seats.value` is a `number`. Without *non-nullable*, every value may be `null`, because `reset()` sets `null`.
- `form.value` leaves out disabled controls, so its fields may be `undefined`. `form.getRawValue()` has all of them, with exact types.
- States: `touched` (left once), `dirty` (changed), `valid`, `pending` (an async validator runs).
- `form.markAllAsTouched()` shows every error, for a submit with empty fields.

### interview
Reactive forms describe the form in the class as typed controls, so validation is testable without the template and the form can change at run time. Template-driven forms keep it in the template with ngModel and suit small forms. I use the non-nullable builder so the types have no null, show errors after a field was touched, and mark all fields as touched on an invalid submit.

### task
Finish `ApplyForm`:

- `email`: required, and a valid address; `years`: a number, at least 0, starting at 0;
- under the email field a `<p class="error">` with **Enter your email** or **This is not an email address**, only after the field was left or after a submit;
- submitting a valid form emits `applied` with `{ email, years }`. An invalid one emits nothing and shows the errors.

### hints
1. When does the user want to see an error: while they write the first letter, or once they have left the field? The control knows that. And a submit counts as leaving every field.
2. Build the group with the non-nullable builder and the validators for required, email and minimum. Bind the form to the group and each input by its control name. In the save method, if the form is invalid mark everything as touched and return, else emit the raw value. The message depends on touched plus which of the two errors the control has.

### why
The type of `applied` fits the form without a cast, because the builder is non-nullable. The same form could now be tested without any HTML.

## step validators
title: Your own validators, also async
kind: code
lang: typescript
check: script
minutes: 8

### concept
A validator is a function: a control in, `null` for "fine" or an object with errors out.

```ts
const noSpaces: ValidatorFn = (control) =>
  control.value.includes(' ') ? { spaces: true } : null;
```

**About several fields:** put it on the **group**, where it can read them all. The error is then on the group, `form.hasError('mismatch')`, not on a control.

```ts
this.fb.group({ password: '', repeat: '' }, { validators: samePassword });
```

**Async:** the same, but it returns an observable (or a promise) of the result.

```ts
const free: AsyncValidatorFn = (control) =>
  timer(300).pipe(
    switchMap(() => this.api.isFree(control.value)),
    map((isFree) => (isFree ? null : { taken: true })),
    catchError(() => of(null)),
  );
```

- It runs only when the **sync** validators are happy.
- On every change Angular **unsubscribes** from the last run. That's why a `timer` in front is a debounce, and an old answer can't win.
- Meanwhile the status is `PENDING`, and `form.valid` is `false`. A submit button should respect that.
- The observable must **complete**, or the form stays pending forever.
- It is a courtesy to the user. The server has to check again.

### interview
A sync validator is a pure function that returns null or an error object; rules across fields go on the group. An async validator returns an observable that must complete. Angular cancels the previous run when the value changes, so a timer at the start debounces it. While it runs the form is pending, not valid, and the server still makes the final check.

### task
In `OfferForm` write both validators:

- `salaryRange`, on the group: `{ range: true }` if `min` is greater than `max`;
- `emailFree`, on `email`: 400 ms after the last key ask `GET /api/taken?email=…`, which answers `true` or `false`. `true` gives `{ taken: true }`. If the request fails, let the address pass.

The template with its messages is given.

### hints
1. One rule needs two fields, so where must it live? For the other, Angular already drops the last run when a new key comes; what is missing is the wait in front of the request.
2. The range validator reads both controls of the group with get and compares their values. The email validator returns a timer of 400 that is switchMapped to the request, mapped to the error object or null, and caught with null at the end. Then hand each to its place: the group's options, and the third entry of the email control.

### why
One request for three quick keys, and the form was pending while it ran. The failing request let the address through: a broken check must not lock the user out, because the server decides in the end.

## step signal-form
title: The same as a signal form
kind: code
lang: typescript
check: script
minutes: 6

### concept
Signal forms, stable since version 22, turn it around: **your signal is the form's data**, and `form()` puts a tree of fields over it.

```ts
readonly model = signal({ name: '', seats: 1 });
readonly booking = form(this.model, (path) => {
  required(path.name, { message: 'Enter a name.' });
  min(path.seats, 1);
});
```

```html
<input [formField]="booking.name" />
@if (booking.name().touched() && booking.name().invalid()) {
  <p>{{ booking.name().errors()[0].message }}</p>
}
```

- `booking.name` is the field; **calling** it, `booking.name()`, gives its state: `value`, `errors`, `touched`, `valid`, `pending`, all signals.
- There is no second copy: set the signal and the field changes, type and the signal changes.
- `submit(form, action)` marks everything as touched, and runs the action only if the form is valid.
- Import them from `@angular/forms/signals`; the directive is `FormField`.

Reactive forms are not going away: knowing them is what most jobs ask for today.

### interview
Signal forms are stable since version 22. The model is a plain signal that I own, form() builds a field tree over it with a validation schema, and each field's state is a set of signals. There's no value to keep in sync by hand, as with reactive forms. For existing apps I'd stay with reactive forms and use the new ones for new screens.

### task
Build `ContactForm` over the given `model`:

- `email` is required (message **Enter your email**) and must be an address (**This is not an email address**);
- its first message is shown in `<p class="error">` once the field is touched and invalid;
- the form's submit calls `save`, which emits `saved` with the model, only when it is valid.

### hints
1. The rules belong in the function you give to form, and the message stays beside its rule. The submit helper already does the marking and the check for you.
2. Create the form over the model with a required and an email rule for the path email, each with a message. Bind the input with the formField directive, and add FormField to imports. In save prevent the event's default action and call submit with the form and an async function that emits the model's value.

### why
There is no `getRawValue()` and no copying: the data was in your own signal all the time, and the form only added rules and state around it.
