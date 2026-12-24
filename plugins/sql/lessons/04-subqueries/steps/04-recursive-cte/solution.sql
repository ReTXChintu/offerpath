WITH RECURSIVE team AS (
  SELECT id, name, 0 AS level
  FROM employees
  WHERE id = 2
  UNION ALL
  SELECT e.id, e.name, t.level + 1
  FROM employees e
  JOIN team t ON e.manager_id = t.id
)
SELECT id, name, level FROM team;
