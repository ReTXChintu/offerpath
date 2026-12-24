-- This only looks at the rows. Turn it into an UPDATE ... RETURNING id.
SELECT id
FROM orders
WHERE status = 'pending' AND created_at < '2025-03-01';
