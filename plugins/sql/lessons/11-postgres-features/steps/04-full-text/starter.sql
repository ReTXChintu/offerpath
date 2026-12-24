SELECT id, name
FROM products
WHERE description LIKE '%wireless%' AND description LIKE '%waterproof%'
ORDER BY id;
