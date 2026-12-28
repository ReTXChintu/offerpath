An `Order` has `Customer`, `City`, `Total` and `Paid`. Write these with LINQ (no loops):

1. `PaidCustomers(orders)`: the customers of the paid orders, biggest total first.
2. `BiggestIn(orders, city)`: the order with the biggest total in that city, or `null` if there is none.
3. `AnyOver(orders, amount)`: `true` if at least one order's total is above `amount`.
