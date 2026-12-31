START TRANSACTION;

INSERT INTO orders (customer_id, status, created_at) VALUES (42, 'pending', NOW());

SET @order_id = (SELECT MAX(id) FROM orders);

INSERT INTO order_items (order_id, product_id, quantity, unit_price)
SELECT @order_id, id, IF(id = 7, 2, 1), price FROM products WHERE id IN (7, 12);

COMMIT;

SELECT product_id, quantity, unit_price FROM order_items WHERE order_id = @order_id;
