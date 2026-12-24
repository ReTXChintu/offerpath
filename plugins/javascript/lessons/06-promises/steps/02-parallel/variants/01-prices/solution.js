async function loadPrices(symbols, getPrice) {
  const values = await Promise.all(symbols.map((symbol) => getPrice(symbol)));
  return Object.fromEntries(symbols.map((symbol, i) => [symbol, values[i]]));
}
