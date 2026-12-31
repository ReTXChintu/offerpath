CREATE INDEX idx_status_created ON orders (status, created_at);

EXPLAIN
SELECT id, created_at, total
FROM orders
WHERE status = 'pending'
ORDER BY created_at DESC, id ASC
LIMIT 20;
