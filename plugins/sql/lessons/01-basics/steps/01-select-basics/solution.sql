SELECT name, price
FROM products
WHERE category_id = 2
ORDER BY price DESC, name
LIMIT 5;
