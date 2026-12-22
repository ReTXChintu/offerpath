-- AlterEnum
ALTER TYPE "PrepQuestionKind" ADD VALUE 'HR';

-- AlterTable
ALTER TABLE "interview_preps" ADD COLUMN     "companyBrief" JSONB;
