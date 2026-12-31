ALTER TABLE orders
  ADD COLUMN coupon_code VARCHAR(20) NULL,
  ALGORITHM = INSTANT;

ALTER TABLE orders
  ADD INDEX idx_customer (customer_id),
  ALGORITHM = INPLACE, LOCK = NONE;
