-- Battle topics were drawn from the grade-curriculum Unit table (see the
-- previous migration), but that pulls in units like "Space" or "Now and
-- Then" that make a poor 60-second word-race topic. Replaces that with a
-- dedicated BattleTopic bank of simple, everyday categories (Animals,
-- Colors, Fruits, ...) seeded from server/content/battle-topics.json,
-- independent of the Learn-module curriculum.
CREATE TABLE "BattleTopic" (
    "id" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "titleEn" TEXT,
    "titleUz" TEXT,
    "emoji" TEXT NOT NULL,
    "words" TEXT[],

    CONSTRAINT "BattleTopic_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BattleTopic_key_key" ON "BattleTopic"("key");

ALTER TABLE "BattleMatch" DROP CONSTRAINT "BattleMatch_unitId_fkey";
ALTER TABLE "BattleMatch" RENAME COLUMN "unitId" TO "topicId";

-- Rows written between the previous migration and this one point at Unit
-- ids, a completely different id space from the new BattleTopic table —
-- there is no valid mapping, so (same reasoning as unitId's original
-- nullability) these are cleared rather than left dangling or backfilled.
UPDATE "BattleMatch" SET "topicId" = NULL WHERE "topicId" IS NOT NULL;

ALTER TABLE "BattleMatch" ADD CONSTRAINT "BattleMatch_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "BattleTopic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
