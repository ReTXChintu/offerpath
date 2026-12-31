A coupon can be used a limited number of times, and only **once per user**. How many uses are left is a number in `coupon:<code>:left` (a missing key means: no such coupon), and the users who had it are the set `coupon:<code>:users`.

Write `redeem(redis, code, userId)`. It returns

- `'ok'` when the user gets the coupon: one use less, and the user is remembered;
- `'already used'` when this user had it before, also when none are left;
- `'sold out'` when none are left, or there is no such coupon.

A refusal changes nothing. Everything in one round trip, and right when hundreds of users click at once.
