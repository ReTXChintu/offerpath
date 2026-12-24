SELECT id, created_at,
       LAG(created_at) OVER (ORDER BY created_at, id) AS prev_created_at
FROM orders
WHERE customer_id = 1500
ORDER BY created_at, id;
