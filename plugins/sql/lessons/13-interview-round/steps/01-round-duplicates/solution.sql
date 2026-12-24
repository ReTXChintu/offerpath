SELECT lower(email) AS email, COUNT(*) AS times
FROM newsletter
GROUP BY lower(email)
HAVING COUNT(*) > 1;
