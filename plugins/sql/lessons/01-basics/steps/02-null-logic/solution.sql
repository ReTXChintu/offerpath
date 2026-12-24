SELECT id, name, COALESCE(city, 'Unknown') AS city
FROM customers
WHERE phone IS NULL AND id <= 40
ORDER BY id;
