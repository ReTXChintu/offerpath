START TRANSACTION;

SET @job_id = NULL;

SELECT id INTO @job_id
FROM jobs
WHERE status = 'queued' AND run_at <= NOW()
ORDER BY run_at, id
LIMIT 1
FOR UPDATE SKIP LOCKED;

UPDATE jobs
SET status = 'running', attempts = attempts + 1, locked_at = NOW()
WHERE id = @job_id;

COMMIT;

SELECT id, type, payload, attempts FROM jobs WHERE id = @job_id;
