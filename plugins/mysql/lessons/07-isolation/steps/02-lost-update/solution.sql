START TRANSACTION;

SELECT stock INTO @stock
FROM products
WHERE id = 7
FOR UPDATE;

UPDATE products
SET stock = @stock - 1
WHERE id = 7 AND @stock > 0;

COMMIT;
