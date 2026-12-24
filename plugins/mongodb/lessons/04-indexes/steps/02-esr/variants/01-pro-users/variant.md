The "pro users" screen runs:

```js
users.find({ plan: 'pro', age: { $gte: 30 } }).sort({ createdAt: -1 })
```

Write `createUserIndex(db)` that creates **one** index on `users` so this query uses an IXSCAN and needs **no in-memory SORT**.
