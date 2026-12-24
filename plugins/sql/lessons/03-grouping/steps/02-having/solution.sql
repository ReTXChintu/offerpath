SELECT customer_id, COUNT(*) AS shipped_orders
FROM orders
WHERE status = 'shipped'
GROUP BY customer_id
HAVING COUNT(*) > 100
ORDER BY shipped_orders DESC, customer_id;
