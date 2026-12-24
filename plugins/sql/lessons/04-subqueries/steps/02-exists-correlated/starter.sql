SELECT c.id, c.name
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.city = 'Pune' AND o.status = 'cancelled' AND c.id <= 300
ORDER BY c.id;
