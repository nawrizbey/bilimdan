-- Live Battle changes from an MCQ trivia quiz to a shared-topic word race
-- (two players type as many valid words from a random Unit as they can in
-- one round). `questionIds` (the old per-match trivia set) is dropped in
-- favor of `unitId`, pointing at the topic drawn for that match. Nullable
-- because historical matches played under the old format have no topic to
-- backfill — BattleQuestion itself is left in place (still used by the admin
-- trivia-content CRUD in server/src/routes/admin.ts) even though Live Battle
-- no longer reads from it.
ALTER TABLE "BattleMatch" DROP COLUMN "questionIds";
ALTER TABLE "BattleMatch" ADD COLUMN "unitId" INTEGER;

ALTER TABLE "BattleMatch" ADD CONSTRAINT "BattleMatch_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
