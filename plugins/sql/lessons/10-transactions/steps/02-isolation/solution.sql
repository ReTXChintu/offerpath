BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT current_setting('transaction_isolation') AS level,
       SUM(balance) AS total
FROM accounts;
COMMIT;
