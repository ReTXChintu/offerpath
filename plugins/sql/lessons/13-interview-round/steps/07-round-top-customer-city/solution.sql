WITH spend AS (
  SELECT c.city, c.id AS customer_id, SUM(o.total) AS spend
  FROM customers c
  JOIN orders o ON o.customer_id = c.id
  WHERE c.city IS NOT NULL AND o.status IN ('paid', 'shipped')
  GROUP BY c.city, c.id
),
ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY city ORDER BY spend DESC, customer_id) AS rn
  FROM spend
)
SELECT city, customer_id, spend
FROM ranked
WHERE rn = 1;
