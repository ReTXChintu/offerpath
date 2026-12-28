-- One Review queue for every mistake (docs/learn.md "The Review queue"):
-- review items also hold cards from interview preps, mock interviews,
-- explain it back, practice and the old Recall flashcards.
ALTER TABLE "review_items" ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'plugin',
ADD COLUMN     "card" JSONB,
ADD COLUMN     "prepId" TEXT;

CREATE INDEX "review_items_userId_source_idx" ON "review_items"("userId", "source");

-- When the old Recall schedules were last moved into the queue (the API
-- moves them the first time the queue is read, then any the classic
-- exercises schedule later).
ALTER TABLE "user_preferences" ADD COLUMN     "recallMovedAt" TIMESTAMP(3);
