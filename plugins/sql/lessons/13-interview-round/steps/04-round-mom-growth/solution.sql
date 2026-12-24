WITH m AS (
  SELECT date_trunc('month', created_at)::date AS month, SUM(total) AS revenue
  FROM orders
  WHERE created_at >= '2025-01-01' AND created_at < '2026-01-01'
    AND status IN ('paid', 'shipped')
  GROUP BY 1
)
SELECT month, revenue,
       LAG(revenue) OVER (ORDER BY month) AS prev_revenue,
       ROUND((revenue - LAG(revenue) OVER (ORDER BY month))
             / NULLIF(LAG(revenue) OVER (ORDER BY month), 0) * 100, 1) AS growth_pct
FROM m
ORDER BY month;
