type Validators<T> = Record<string, (value: any) => string | null>;

function validate<T>(values: T, validators: Validators<T>): string[] {
  const errors: string[] = [];
  for (const key in validators) {
    const message = validators[key]((values as any)[key]);
    if (message) errors.push(`${String(key)}: ${message}`);
  }
  return errors;
}
