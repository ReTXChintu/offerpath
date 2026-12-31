CREATE TABLE payments (
  id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  amount    FLOAT NOT NULL,
  method    ENUM('card', 'upi') NOT NULL,
  is_refund BOOLEAN NOT NULL,
  paid_at   DATETIME NOT NULL,
  due_on    DATE NULL
);
