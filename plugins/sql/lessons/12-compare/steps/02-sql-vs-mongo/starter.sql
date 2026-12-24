SELECT customer_id, COUNT(*) AS orders
FROM orders
GROUP BY customer_id
LIMIT 5;
