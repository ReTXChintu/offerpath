SELECT id, created_at, total
FROM orders
ORDER BY created_at, id
LIMIT 10 OFFSET 10;
