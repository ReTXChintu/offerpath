-- CreateTable
CREATE TABLE "company_scans" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "jobsFound" INTEGER NOT NULL DEFAULT 0,
    "outsideLocations" INTEGER NOT NULL DEFAULT 0,
    "fitCount" INTEGER NOT NULL DEFAULT 0,
    "jobs" JSONB NOT NULL,
    "chosenIds" TEXT[],
    "resumeIds" TEXT[],
    "pack" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_scans_pkey" PRIMARY KEY ("userId","id")
);

-- CreateIndex
CREATE INDEX "company_scans_userId_createdAt_idx" ON "company_scans"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "company_scans" ADD CONSTRAINT "company_scans_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
