-- "Taza tema úyreniw" (Learn a New Topic) grammar/pronunciation module —
-- docs/new-topic-spec.md. One row per (user, topic); the exercises themselves
-- live in server/content/topics-g5.json and are never stored in the DB, so
-- content edits need no migration.
--
-- `answeredIds` is what makes XP award-once: an exercise id already in the
-- array is still graded for the student, but awards no XP and doesn't
-- re-count toward the skill bands.
CREATE TABLE "TopicProgress" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "unitOrder" INTEGER NOT NULL,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "answeredIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TopicProgress_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TopicProgress_userId_unitOrder_key" ON "TopicProgress"("userId", "unitOrder");

CREATE INDEX "TopicProgress_userId_idx" ON "TopicProgress"("userId");

ALTER TABLE "TopicProgress" ADD CONSTRAINT "TopicProgress_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
