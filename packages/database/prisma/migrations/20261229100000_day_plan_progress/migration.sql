-- "Start my day": where the user is in today's plan (done, skipped, the
-- step playing), so it can be paused and picked up on any device.
ALTER TABLE "daily_plans" ADD COLUMN     "progress" JSONB NOT NULL DEFAULT '{}';
