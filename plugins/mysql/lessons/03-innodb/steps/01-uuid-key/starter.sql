CREATE TABLE invoices (
  id          CHAR(36) NOT NULL PRIMARY KEY,
  customer_id INT UNSIGNED NOT NULL,
  total       DECIMAL(10,2) NOT NULL
);

INSERT INTO invoices (id, customer_id, total) VALUES (UUID(), 42, 990.00);

SELECT id AS public_id FROM invoices WHERE customer_id = 42;
