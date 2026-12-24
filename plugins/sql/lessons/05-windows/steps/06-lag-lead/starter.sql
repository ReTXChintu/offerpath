SELECT id, created_at, created_at AS prev_created_at
FROM orders
WHERE customer_id = 1500
ORDER BY created_at, id;
