CREATE INDEX idx_customer ON orders (customer_id);
CREATE INDEX idx_order ON order_items (order_id);

EXPLAIN
SELECT o.id, o.created_at, i.product_id, i.quantity
FROM orders o
JOIN order_items i ON i.order_id = o.id
WHERE o.customer_id = 42;
