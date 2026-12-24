SELECT date_trunc('month', created_at)::date AS month,
       SUM(total) AS revenue
FROM orders
WHERE created_at >= '2025-01-01' AND created_at < '2026-01-01'
  AND status IN ('paid', 'shipped')
GROUP BY 1
ORDER BY 1;
