SELECT id, name, price, category_id
FROM products
WHERE name LIKE 'Smart%'
  AND price BETWEEN 50 AND 1500
  AND category_id IN (1, 5)
ORDER BY id;
