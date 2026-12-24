-- CreateEnum
CREATE TYPE "PracticeRoomStatus" AS ENUM ('OPEN', 'ENDED');

-- CreateTable
CREATE TABLE "practice_rooms" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "prepId" TEXT,
    "title" TEXT NOT NULL,
    "technologies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hintsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "tokenHash" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "status" "PracticeRoomStatus" NOT NULL DEFAULT 'OPEN',
    "guestName" TEXT,
    "guestJoinedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "practice_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_room_exchanges" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL DEFAULT '',
    "topic" TEXT NOT NULL DEFAULT '',
    "keyPoints" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hintShown" BOOLEAN NOT NULL DEFAULT false,
    "score" INTEGER,
    "corrections" JSONB,
    "mistakes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "covered" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "missed" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "feedback" TEXT,
    "improvedAnswer" TEXT,
    "prepQuestionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "gradedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "practice_room_exchanges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "practice_rooms_tokenHash_key" ON "practice_rooms"("tokenHash");

-- CreateIndex
CREATE INDEX "practice_rooms_userId_createdAt_idx" ON "practice_rooms"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "practice_room_exchanges_roomId_order_key" ON "practice_room_exchanges"("roomId", "order");

-- AddForeignKey
ALTER TABLE "practice_rooms" ADD CONSTRAINT "practice_rooms_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_rooms" ADD CONSTRAINT "practice_rooms_prepId_fkey" FOREIGN KEY ("prepId") REFERENCES "interview_preps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_room_exchanges" ADD CONSTRAINT "practice_room_exchanges_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "practice_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
