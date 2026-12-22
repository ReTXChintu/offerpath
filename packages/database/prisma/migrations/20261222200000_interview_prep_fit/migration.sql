-- AlterTable
ALTER TABLE "interview_preps" ADD COLUMN     "fit" JSONB,
ADD COLUMN     "jdSource" TEXT;

-- CreateTable
CREATE TABLE "interview_prep_links" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "interviewId" TEXT NOT NULL,
    "prepId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interview_prep_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "interview_prep_links_prepId_idx" ON "interview_prep_links"("prepId");

-- CreateIndex
CREATE UNIQUE INDEX "interview_prep_links_userId_applicationId_interviewId_key" ON "interview_prep_links"("userId", "applicationId", "interviewId");

-- AddForeignKey
ALTER TABLE "interview_prep_links" ADD CONSTRAINT "interview_prep_links_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_prep_links" ADD CONSTRAINT "interview_prep_links_prepId_fkey" FOREIGN KEY ("prepId") REFERENCES "interview_preps"("id") ON DELETE SET NULL ON UPDATE CASCADE;
