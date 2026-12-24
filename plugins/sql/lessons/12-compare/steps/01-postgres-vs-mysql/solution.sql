SELECT name, COALESCE(phone, 'n/a') AS phone
FROM customers
ORDER BY id
LIMIT 5 OFFSET 10;
