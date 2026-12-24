CREATE INDEX orders_customer_idx ON orders (customer_id);
EXPLAIN SELECT customer_id, total FROM orders WHERE customer_id = 42;
