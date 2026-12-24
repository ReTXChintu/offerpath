SELECT c.city, o.status, COUNT(*) AS n
FROM orders o
JOIN customers c ON c.id = o.customer_id
GROUP BY c.city, o.status;
