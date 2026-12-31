A price change runs in a transaction that stays open for a while:

```sql
UPDATE products SET price = price * 1.05 WHERE category = 'Books';
```

Meanwhile nobody can sell a product of **any** category, because selling changes its stock. Create an index, so that only the books are locked.
