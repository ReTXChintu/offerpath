BEGIN;
SELECT id, balance FROM accounts WHERE id IN (1, 3) ORDER BY id FOR UPDATE;
UPDATE accounts SET balance = balance - 200 WHERE id = 1;
UPDATE accounts SET balance = balance + 200 WHERE id = 3;
COMMIT;
