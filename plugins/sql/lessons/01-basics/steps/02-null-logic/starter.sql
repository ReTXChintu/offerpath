-- Why does this return no rows?
SELECT id, name, city
FROM customers
WHERE phone = NULL AND id <= 40
ORDER BY id;
