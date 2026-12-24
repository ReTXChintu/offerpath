type Validators<T> = { [K in keyof T]: (value: T[K]) => string | null };

function validate<T>(values: T, validators: Validators<T>): string[] {
  const errors: string[] = [];
  for (const key in validators) {
    const message = validators[key](values[key]);
    if (message) errors.push(`${String(key)}: ${message}`);
  }
  return errors;
}
