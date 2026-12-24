SELECT c.name AS category, p.name AS product,
       SUM(oi.quantity * oi.unit_price) AS revenue
FROM order_items oi
JOIN products p   ON p.id = oi.product_id
JOIN categories c ON c.id = p.category_id
GROUP BY c.name, p.name
ORDER BY revenue DESC
LIMIT 3;
