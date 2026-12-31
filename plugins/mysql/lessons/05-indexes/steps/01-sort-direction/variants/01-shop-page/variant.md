The shop's category page shows the best stocked products first; with the same stock, the cheaper one first:

```sql
SELECT id, name, stock, price
FROM products
WHERE category = 'Audio'
ORDER BY stock DESC, price ASC
LIMIT 5;
```

Create **one** index on `products` so that MySQL reads only the 5 rows it returns, with no filesort.
