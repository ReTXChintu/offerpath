-- Medals on plugin steps (the daily missions), kept with step progress so
-- every device counts the same medals (docs/daily-mission.md).
ALTER TABLE "step_progress" ADD COLUMN     "medal" TEXT,
ADD COLUMN     "bronzeOn" DATE,
ADD COLUMN     "silverOn" DATE,
ADD COLUMN     "goldOn" DATE,
ADD COLUMN     "bestSeconds" INTEGER;

-- Today's daily mission, kept for the learning day.
ALTER TABLE "study_days" ADD COLUMN     "mission" TEXT;
