SELECT c.id, c.name
FROM customers c
WHERE c.city = 'Pune'
  AND c.id <= 300
  AND EXISTS (SELECT 1 FROM orders o
              WHERE o.customer_id = c.id AND o.status = 'cancelled')
ORDER BY c.id;
