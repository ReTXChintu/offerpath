SELECT name, IFNULL(phone, 'n/a') AS phone
FROM customers
ORDER BY id
LIMIT 10, 5;
