`feeFor(method)` returns the fee in percent for a payment method: `'card'` 2, `'upi'` 0, `'cash'` 0.

1. Write `assertNever(value: never): never` that throws an `Error`.
2. Use it in the `default` branch instead of returning `0`.

Keep the `PaymentMethod` line as it is: the checks add `'wallet'` to it and expect your switch to stop compiling.
