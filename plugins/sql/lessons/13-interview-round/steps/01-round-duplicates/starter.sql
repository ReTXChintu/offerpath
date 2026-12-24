SELECT email, COUNT(*) AS times
FROM newsletter
GROUP BY email
HAVING COUNT(*) > 1;
