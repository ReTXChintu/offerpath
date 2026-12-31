SELECT DATE(created_at) AS day, COUNT(*) AS refunds
FROM orders
WHERE status = 'refunded'
  AND created_at >= '2026-03-01' AND created_at < '2026-03-15'
GROUP BY day
ORDER BY day;
