CREATE INDEX idx_created_status_total ON orders (created_at, status, total);

EXPLAIN
SELECT status, COUNT(*) AS orders, SUM(total) AS revenue
FROM orders
WHERE created_at >= '2026-06-01' AND created_at < '2026-07-01'
GROUP BY status;
