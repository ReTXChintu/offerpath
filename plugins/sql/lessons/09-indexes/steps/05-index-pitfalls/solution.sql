CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders (created_at);

SELECT id, total
FROM orders
WHERE created_at >= '2026-03-15' AND created_at < '2026-03-16';
