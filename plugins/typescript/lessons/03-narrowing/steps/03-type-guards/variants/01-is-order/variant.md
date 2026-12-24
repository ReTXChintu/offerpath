1. Make `isOrder` a **type guard** for `Order` that takes `unknown`. It returns `true` only for an object (not null) with a string `id`, a number `total` and an array `items`, and `false` (a real boolean) otherwise.
2. `sumTotals(items)` must then compile without changes to its body.
