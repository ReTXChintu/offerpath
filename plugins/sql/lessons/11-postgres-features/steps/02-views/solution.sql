CREATE MATERIALIZED VIEW monthly_revenue AS
SELECT date_trunc('month', created_at)::date AS month, SUM(total) AS revenue
FROM orders
WHERE status IN ('paid', 'shipped')
GROUP BY 1;

SELECT * FROM monthly_revenue ORDER BY month;
