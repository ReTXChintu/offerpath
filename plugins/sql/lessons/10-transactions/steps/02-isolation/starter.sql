BEGIN;
SELECT current_setting('transaction_isolation') AS level,
       SUM(balance) AS total
FROM accounts;
COMMIT;
