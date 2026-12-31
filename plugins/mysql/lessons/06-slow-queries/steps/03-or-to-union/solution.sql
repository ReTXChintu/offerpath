SELECT id, customer_id, total
FROM orders
WHERE id = 1234
UNION
SELECT o.id, o.customer_id, o.total
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.email = 'jonas.haddad77@example.com';
