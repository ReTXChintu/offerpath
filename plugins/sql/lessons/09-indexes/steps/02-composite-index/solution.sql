CREATE INDEX orders_status_created_idx ON orders (status, created_at);
EXPLAIN
SELECT id, created_at FROM orders
WHERE status = 'pending' AND created_at >= '2026-06-01'
ORDER BY created_at LIMIT 20;
