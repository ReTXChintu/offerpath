INSERT INTO login_failures (email, failures, last_at)
VALUES ('meera@example.com', 1, '2026-03-02 09:30:00') AS new
ON DUPLICATE KEY UPDATE failures = login_failures.failures + 1, last_at = new.last_at;
