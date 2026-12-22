-- CreateEnum
CREATE TYPE "PrepLessonStatus" AS ENUM ('PENDING', 'WRITING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "interview_prep_lessons" (
    "id" TEXT NOT NULL,
    "prepId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "topic" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "covers" TEXT NOT NULL,
    "familiarity" TEXT NOT NULL,
    "status" "PrepLessonStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "content" JSONB,
    "learnedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interview_prep_lessons_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "interview_prep_lessons_prepId_order_idx" ON "interview_prep_lessons"("prepId", "order");

-- AddForeignKey
ALTER TABLE "interview_prep_lessons" ADD CONSTRAINT "interview_prep_lessons_prepId_fkey" FOREIGN KEY ("prepId") REFERENCES "interview_preps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
