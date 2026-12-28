The table `op-ddb-patterns-products` holds `{ productId: 'p-1', name: 'Keyboard', stock: 5 }`. Many buyers can click at the same moment.

1. Finish `buy(qty)`: it takes `qty` off `stock` **only if** there is enough stock, in one atomic update. It returns `'ok'`, or `'sold-out'` when the condition fails (catch only `ConditionalCheckFailedException`).
2. `main()` buys 3, then 3 again, then 2. Expected: `['ok', 'sold-out', 'ok']`, and the stock ends at 0, never below.
