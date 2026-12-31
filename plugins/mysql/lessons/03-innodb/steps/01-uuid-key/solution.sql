CREATE TABLE invoices (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id   BINARY(16) NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  total       DECIMAL(10,2) NOT NULL,
  UNIQUE KEY uq_public_id (public_id)
);

INSERT INTO invoices (public_id, customer_id, total) VALUES (UUID_TO_BIN(UUID()), 42, 990.00);

SELECT BIN_TO_UUID(public_id) AS public_id FROM invoices WHERE customer_id = 42;
