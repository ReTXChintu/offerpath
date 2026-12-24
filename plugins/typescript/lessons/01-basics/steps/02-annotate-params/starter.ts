function formatPrice(amount, currency, decimals = 2) {
  return amount.toFixed(decimals) + ' ' + currency;
}
