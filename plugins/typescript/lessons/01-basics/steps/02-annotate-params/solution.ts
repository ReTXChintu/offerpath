type Currency = 'EUR' | 'USD' | 'INR';

function formatPrice(amount: number, currency: Currency, decimals = 2): string {
  return amount.toFixed(decimals) + ' ' + currency;
}
