-- AlterTable
ALTER TABLE "user_preferences" ADD COLUMN     "learnAiDailyCap" INTEGER NOT NULL DEFAULT 40;

-- AlterTable
ALTER TABLE "study_days" ADD COLUMN     "aiCalls" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "picks" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "explain_backs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pluginId" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "spoken" BOOLEAN NOT NULL DEFAULT false,
    "score" INTEGER NOT NULL,
    "grade" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "explain_backs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "explain_backs_userId_pluginId_idx" ON "explain_backs"("userId", "pluginId");
