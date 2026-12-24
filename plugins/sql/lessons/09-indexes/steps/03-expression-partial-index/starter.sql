-- email already has a UNIQUE index... so why is this still a Seq Scan?
EXPLAIN SELECT id FROM customers WHERE lower(email) = 'diya.sharma1@example.com';
