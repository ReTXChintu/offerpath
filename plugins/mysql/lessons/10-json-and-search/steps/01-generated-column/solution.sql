ALTER TABLE events
  ADD COLUMN user_id INT UNSIGNED GENERATED ALWAYS AS (payload->>'$.userId') VIRTUAL,
  ADD INDEX idx_user (user_id);

SELECT id FROM events WHERE user_id = 42;
