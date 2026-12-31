SELECT o.id, o.customer_id, o.total
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.id = 1234 OR c.email = 'jonas.haddad77@example.com';
