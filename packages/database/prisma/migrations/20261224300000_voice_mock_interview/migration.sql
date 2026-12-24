-- Voice mock interviews (docs/mock-interview.md): the mode, its options, and
-- the delivery measures (numbers and short labels only).

-- AlterTable
ALTER TABLE "mock_interviews" ADD COLUMN     "delivery" JSONB,
ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'TEXT',
ADD COLUMN     "options" JSONB;

-- AlterTable
ALTER TABLE "mock_interview_turns" ADD COLUMN     "delivery" JSONB;

-- CreateIndex
CREATE INDEX "mock_interviews_userId_startedAt_idx" ON "mock_interviews"("userId", "startedAt");
