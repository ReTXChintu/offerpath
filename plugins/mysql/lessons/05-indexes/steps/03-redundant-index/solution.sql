ALTER TABLE orders ALTER INDEX idx_customer INVISIBLE;

EXPLAIN SELECT id FROM orders WHERE customer_id = 42 ORDER BY created_at DESC;
