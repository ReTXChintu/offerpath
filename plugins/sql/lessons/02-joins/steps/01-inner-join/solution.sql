SELECT o.id AS order_id, c.name AS customer_name, o.status
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.id BETWEEN 1 AND 5
ORDER BY o.id;
