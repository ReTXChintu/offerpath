-- Shows the duplicates, but deletes nothing yet:
SELECT id, email,
       ROW_NUMBER() OVER (PARTITION BY lower(email) ORDER BY id) AS rn
FROM newsletter;
