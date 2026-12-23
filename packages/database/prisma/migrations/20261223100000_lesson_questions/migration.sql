-- AlterTable
ALTER TABLE "interview_prep_lessons" ADD COLUMN     "questionsError" TEXT,
ADD COLUMN     "questionsStatus" TEXT;

-- AlterTable
ALTER TABLE "interview_prep_questions" ADD COLUMN     "lessonId" TEXT;

-- CreateIndex
CREATE INDEX "interview_prep_questions_lessonId_idx" ON "interview_prep_questions"("lessonId");

-- AddForeignKey
ALTER TABLE "interview_prep_questions" ADD CONSTRAINT "interview_prep_questions_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "interview_prep_lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
