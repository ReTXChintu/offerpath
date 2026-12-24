Write `statusInMumbai()`. It returns a pipeline for `orders` that gives, for orders in the city **Mumbai** only, one document per status:

```js
{ status: 'paid', orders: 120, revenue: 345600 }
```

sorted by `revenue` descending. `$match` must be the first stage.
