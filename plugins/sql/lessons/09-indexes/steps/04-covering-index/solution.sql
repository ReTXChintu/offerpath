CREATE INDEX orders_customer_total_idx ON orders (customer_id) INCLUDE (total);
EXPLAIN SELECT customer_id, total FROM orders WHERE customer_id = 42;
