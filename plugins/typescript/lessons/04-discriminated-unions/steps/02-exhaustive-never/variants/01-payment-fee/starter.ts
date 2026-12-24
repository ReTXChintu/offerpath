type PaymentMethod = 'card' | 'upi' | 'cash';

function feeFor(method: PaymentMethod): number {
  switch (method) {
    case 'card':
      return 2;
    case 'upi':
      return 0;
    case 'cash':
      return 0;
    default:
      return 0;
  }
}
