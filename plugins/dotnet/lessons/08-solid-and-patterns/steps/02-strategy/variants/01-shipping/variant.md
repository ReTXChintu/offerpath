`IShippingStrategy` has `Method` and `Cost(kg)`. Write:

1. `Standard`: method `"STANDARD"`, cost 50 + 10 per kg.
2. `Express`: method `"EXPRESS"`, cost 100 + 20 per kg.
3. `Pickup`: method `"PICKUP"`, cost 0.
4. `ShippingCalculator` gets `IEnumerable<IShippingStrategy>` in its constructor. `Quote(method, kg)` picks the strategy by method (**ignoring case**) and returns its cost. An unknown method throws `ArgumentException` with the message `"Unknown shipping method: drone"`.

The check also passes a new strategy your code has never seen.
