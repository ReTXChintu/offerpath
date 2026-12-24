CREATE INDEX orders_created_status_idx ON orders (created_at, status);
EXPLAIN
SELECT id, created_at FROM orders
WHERE status = 'pending' AND created_at >= '2026-06-01'
ORDER BY created_at LIMIT 20;
