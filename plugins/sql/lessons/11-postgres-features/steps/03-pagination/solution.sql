SELECT id, created_at, total
FROM orders
WHERE (created_at, id) > ('2026-06-01 12:00:00', 74500)
ORDER BY created_at, id
LIMIT 10;
