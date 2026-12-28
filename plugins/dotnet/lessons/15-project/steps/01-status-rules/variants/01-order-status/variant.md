An online order moves through `OrderStatus`, and `OrderRules.CanMove(from, to)` returns `true` only for these moves (and for staying on the same status):

| From | Allowed to |
|---|---|
| Pending | Paid, Cancelled |
| Paid | Shipped, Cancelled |
| Shipped | Delivered |
| Delivered, Cancelled | nothing else (final) |
