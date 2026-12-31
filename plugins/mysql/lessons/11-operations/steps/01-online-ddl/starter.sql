ALTER TABLE orders
  ADD COLUMN coupon_code VARCHAR(20) NULL,
  ADD INDEX idx_customer (customer_id),
  ALGORITHM = INSTANT;
