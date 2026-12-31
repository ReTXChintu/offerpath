ALTER TABLE events ADD COLUMN user_id INT UNSIGNED NULL, ADD INDEX idx_user (user_id);

UPDATE events SET user_id = payload->>'$.userId';

SELECT id FROM events WHERE payload->>'$.userId' = '42';
