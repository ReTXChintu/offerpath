`loadPrices(symbols, getPrice)` returns a promise of an object with each symbol's price, for example `{ AAPL: 190, MSFT: 410 }`. Each `getPrice(symbol)` takes 200 ms.

It works, but 3 symbols take 600 ms. Make the calls run in parallel, so it takes about 200 ms.
