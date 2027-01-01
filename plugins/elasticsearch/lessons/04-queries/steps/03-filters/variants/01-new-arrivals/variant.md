A page shows what is new in the shop. There are no search words here, only questions with yes or no.

Write `newArrivals(client, { from, to, withoutBrands, minRating })` for the index `products`. It returns an array of `sku`s, the **newest** `released` first, at most 50.

- `from` and `to` are days such as `'2026-04-01'`, both **included**. `to` may be missing.
- `withoutBrands`: an array; products of these brands are left out. It may be missing or empty.
- `minRating`: this `rating` or better. It may be missing.

Nothing is scored: everything is a filter.
