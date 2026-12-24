SELECT o.id AS order_id, c.name AS customer_name, c.city
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.id BETWEEN 10 AND 14
ORDER BY o.id;
