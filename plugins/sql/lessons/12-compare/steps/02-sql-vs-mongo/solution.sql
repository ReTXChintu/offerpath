SELECT customer_id, COUNT(*) AS orders, SUM(total) AS revenue
FROM orders
WHERE status = 'paid'
GROUP BY customer_id
ORDER BY orders DESC, customer_id
LIMIT 5;
