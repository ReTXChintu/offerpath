async function loadPrices(symbols, getPrice) {
  const prices = {};
  for (const symbol of symbols) {
    prices[symbol] = await getPrice(symbol);
  }
  return prices;
}
