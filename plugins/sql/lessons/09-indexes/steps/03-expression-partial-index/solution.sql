CREATE INDEX customers_lower_email_idx ON customers (lower(email));
EXPLAIN SELECT id FROM customers WHERE lower(email) = 'diya.sharma1@example.com';
