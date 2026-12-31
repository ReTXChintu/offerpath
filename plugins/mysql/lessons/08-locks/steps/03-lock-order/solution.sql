START TRANSACTION;

SELECT id FROM accounts WHERE id IN (@from, @to) ORDER BY id FOR UPDATE;

UPDATE accounts SET balance = balance - @amount WHERE id = @from;
UPDATE accounts SET balance = balance + @amount WHERE id = @to;

COMMIT;
