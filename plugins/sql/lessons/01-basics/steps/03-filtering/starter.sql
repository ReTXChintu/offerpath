SELECT id, name, price, category_id
FROM products
WHERE name LIKE '%Smart%' OR category_id = 1
ORDER BY id;
