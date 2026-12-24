Write `productsAfter(db, after, size)` for a "cheapest first" product list with keyset pagination:

- products sorted by `price` **ascending**, and by `_id` ascending when prices tie;
- `after` is `null` for the first page, otherwise `{ price, _id }` of the last product shown;
- return `{ items, next }`, with `next` = `{ price, _id }` of the last item, or `null` when the page is not full;
- don't use skip.
