Shops offer the same product at different prices. The offers of a product are the sorted set `offers:<productId>`, with the shop as the member and the price as the score.

- `setOffer(redis, productId, shop, price)` sets a shop's price. A new price **replaces** the old one.
- `cheapest(redis, productId, count)` returns the `count` cheapest offers as `[{ shop, price }]`, cheapest first, with `price` as a number.
- `countBelow(redis, productId, price)` returns how many offers are **lower** than `price`. An offer at exactly this price doesn't count.

None of them may read all offers.
