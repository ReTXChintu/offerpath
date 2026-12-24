WITH spend AS (
  SELECT customer_id, SUM(total) AS total_spent
  FROM orders
  WHERE status IN ('paid', 'shipped')
  GROUP BY customer_id
),
avg_spend AS (
  SELECT AVG(total_spent) AS avg_spent FROM spend
)
SELECT s.customer_id, s.total_spent
FROM spend s
CROSS JOIN avg_spend a
WHERE s.total_spent > 5 * a.avg_spent;
