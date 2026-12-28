Finish the generic `Inventory<T>` (where `T` is a class that implements `ISku`, which has a `string Sku`), keeping the items in a `Dictionary<string, T>`:

- `Add(item)` throws `InvalidOperationException` if an item with the same `Sku` is already there;
- `Find(sku)` returns the item or `null`;
- `All()` returns an `IReadOnlyList<T>` sorted by `Sku`;
- `Remove(sku)` returns `true` if it removed something;
- `Count`.
