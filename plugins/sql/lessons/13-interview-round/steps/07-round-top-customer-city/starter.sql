SELECT c.city, MAX(o.total) AS spend
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.city IS NOT NULL
GROUP BY c.city;
