-- Standalone "Listen & Learn" feature removed entirely (the Learn module's
-- own internal listen_pick exercise is untouched and unaffected). Old
-- AnswerAttempt rows with source='listen' are cleared as part of the same
-- cleanup since that whole table's only remaining purpose was this feature's
-- offline-replay idempotency.
DROP TABLE "ListenQuestion";
DROP TABLE "AnswerAttempt";

-- 4-skill (Listening/Reading/Writing/Speaking) IELTS-style band score
-- feature — correct/total counters per skill, incremented inline at the
-- Learn module's /answer chokepoint (see server/src/lib/skills.ts).
ALTER TABLE "User"
  ADD COLUMN "listeningCorrect" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "listeningTotal" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "readingCorrect" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "readingTotal" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "writingCorrect" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "writingTotal" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "speakingCorrect" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "speakingTotal" INTEGER NOT NULL DEFAULT 0;
