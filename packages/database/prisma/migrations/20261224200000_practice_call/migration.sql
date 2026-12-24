-- CreateEnum
CREATE TYPE "PracticeCallStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateTable
CREATE TABLE "practice_calls" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "prepId" TEXT,
    "title" TEXT NOT NULL,
    "status" "PracticeCallStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "practice_calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_call_exchanges" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL DEFAULT '',
    "score" INTEGER,
    "topic" TEXT,
    "corrections" JSONB,
    "feedback" JSONB,
    "improvedAnswer" TEXT,
    "prepQuestionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "practice_call_exchanges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "practice_calls_userId_createdAt_idx" ON "practice_calls"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "practice_call_exchanges_callId_order_key" ON "practice_call_exchanges"("callId", "order");

-- AddForeignKey
ALTER TABLE "practice_calls" ADD CONSTRAINT "practice_calls_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_calls" ADD CONSTRAINT "practice_calls_prepId_fkey" FOREIGN KEY ("prepId") REFERENCES "interview_preps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_call_exchanges" ADD CONSTRAINT "practice_call_exchanges_callId_fkey" FOREIGN KEY ("callId") REFERENCES "practice_calls"("id") ON DELETE CASCADE ON UPDATE CASCADE;
