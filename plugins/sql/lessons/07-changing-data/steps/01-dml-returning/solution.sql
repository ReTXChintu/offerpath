UPDATE orders
SET status = 'cancelled'
WHERE status = 'pending' AND created_at < '2025-03-01'
RETURNING id;
