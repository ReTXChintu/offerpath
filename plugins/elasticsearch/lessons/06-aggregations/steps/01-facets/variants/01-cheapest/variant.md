The start page shows one box for each category, with its cheapest product.

Write `categoryBoxes(client)` for the index `products`. With **one** request and no hits in the answer, it returns an entry for every category, sorted by category name:

```js
[{ category: 'accessories', products: 3, cheapest: { sku: 'wc-02', price: 3.5 } }, …]
```

Only products that are **in stock** count, for everything.
