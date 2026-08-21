-- TASK.md B2: quiz/battle question banks get a `lang` column so a bilingual
-- (kaa + uz) content set can coexist. Existing rows are all Karakalpak, so
-- the default backfills them correctly with no data change.
ALTER TABLE "QuizQuestion" ADD COLUMN "lang" TEXT NOT NULL DEFAULT 'kaa';
ALTER TABLE "BattleQuestion" ADD COLUMN "lang" TEXT NOT NULL DEFAULT 'kaa';

CREATE INDEX "QuizQuestion_lang_idx" ON "QuizQuestion"("lang");
CREATE INDEX "BattleQuestion_lang_idx" ON "BattleQuestion"("lang");
