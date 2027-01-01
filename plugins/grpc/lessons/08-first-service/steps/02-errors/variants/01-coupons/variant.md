A shop has coupons. Write `createHandlers(store)` for `GetCoupon` and `RedeemCoupon`, with the wrapper `unary(fn)` around both.

| Case | Code |
|---|---|
| the `code` is empty (both methods) | `INVALID_ARGUMENT` |
| there is no such coupon (`store.find(code)` gives `null`) | `NOT_FOUND` |
| redeem a coupon that is `expired` | `FAILED_PRECONDITION` |
| redeem a coupon whose `uses` have reached its `limit` | `RESOURCE_EXHAUSTED` |
| anything else is thrown | `INTERNAL`, details `Something went wrong.`, and the original error goes to `console.error` |

`store.redeem(code)` counts one use and returns the coupon. An expired coupon that is also used up is `FAILED_PRECONDITION`.
