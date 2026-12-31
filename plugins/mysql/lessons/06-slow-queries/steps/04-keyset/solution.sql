SELECT id, created_at, total
FROM orders
WHERE created_at <= '2026-03-15 11:20:00'
  AND (created_at < '2026-03-15 11:20:00' OR id < 18943)
ORDER BY created_at DESC, id DESC
LIMIT 20;
