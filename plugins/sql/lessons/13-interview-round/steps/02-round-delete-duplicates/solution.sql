DELETE FROM newsletter
WHERE id IN (
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY lower(email) ORDER BY id) AS rn
    FROM newsletter
  ) t
  WHERE rn > 1
);
