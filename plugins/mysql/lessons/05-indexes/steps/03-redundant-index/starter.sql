ALTER TABLE orders ALTER INDEX idx_customer_created INVISIBLE;

EXPLAIN SELECT id FROM orders WHERE customer_id = 42 ORDER BY created_at DESC;
