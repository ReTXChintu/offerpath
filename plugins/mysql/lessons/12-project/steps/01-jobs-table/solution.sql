CREATE TABLE jobs (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  type       VARCHAR(40) NOT NULL,
  payload    JSON NOT NULL,
  status     VARCHAR(20) NOT NULL DEFAULT 'queued',
  attempts   INT NOT NULL DEFAULT 0,
  run_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at  DATETIME NULL,
  last_error VARCHAR(500) NULL,
  KEY idx_status_run_at (status, run_at)
);
