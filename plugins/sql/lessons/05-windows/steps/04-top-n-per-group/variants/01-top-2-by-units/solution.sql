WITH sold AS (
  SELECT c.name AS category, p.id AS product_id, p.name AS product,
         SUM(oi.quantity) AS units
  FROM order_items oi
  JOIN products p   ON p.id = oi.product_id
  JOIN categories c ON c.id = p.category_id
  GROUP BY c.name, p.id, p.name
),
ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY category ORDER BY units DESC, product_id) AS rn
  FROM sold
)
SELECT category, product, units
FROM ranked
WHERE rn <= 2;
