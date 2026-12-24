SELECT name, price
FROM products
WHERE price > AVG(price);   -- error: aggregates are not allowed in WHERE
