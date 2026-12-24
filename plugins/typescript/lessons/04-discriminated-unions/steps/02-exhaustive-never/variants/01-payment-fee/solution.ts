type PaymentMethod = 'card' | 'upi' | 'cash';

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}

function feeFor(method: PaymentMethod): number {
  switch (method) {
    case 'card':
      return 2;
    case 'upi':
      return 0;
    case 'cash':
      return 0;
    default:
      return assertNever(method);
  }
}
