SELECT customer_id, COUNT(*) AS shipped_orders
FROM orders
GROUP BY customer_id
ORDER BY shipped_orders DESC, customer_id;
