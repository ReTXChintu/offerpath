CREATE INDEX idx_day ON orders ((DATE(created_at)));

EXPLAIN
SELECT COUNT(*) AS orders, SUM(total) AS revenue
FROM orders
WHERE DATE(created_at) = '2026-03-15';
