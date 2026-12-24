Type `sortBy(items, key)`: it returns a **new** array sorted by `key`, smallest first, and leaves `items` unchanged.

- `sortBy(products, 'price')` returns the same element type as `products`;
- `sortBy(products, 'colour')` (a key products don't have) must be a **type error**;
- no `any` and no `as` casts.
