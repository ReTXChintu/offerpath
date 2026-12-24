SELECT id, created_at, total, SUM(total) OVER () AS running_total
FROM orders
WHERE customer_id = 1500
ORDER BY created_at, id;
