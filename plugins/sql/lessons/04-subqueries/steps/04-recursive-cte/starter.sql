-- Only finds direct reports, not the whole tree:
SELECT id, name, 1 AS level
FROM employees
WHERE manager_id = 2;
