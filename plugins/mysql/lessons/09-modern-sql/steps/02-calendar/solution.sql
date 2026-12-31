WITH RECURSIVE days (day) AS (
  SELECT DATE('2026-03-01')
  UNION ALL
  SELECT day + INTERVAL 1 DAY FROM days WHERE day < '2026-03-14'
)
SELECT
  d.day,
  COUNT(o.id) AS refunds,
  SUM(COUNT(o.id)) OVER (ORDER BY d.day) AS running_total
FROM days d
LEFT JOIN orders o
  ON o.status = 'refunded'
  AND o.created_at >= d.day
  AND o.created_at < d.day + INTERVAL 1 DAY
GROUP BY d.day
ORDER BY d.day;
