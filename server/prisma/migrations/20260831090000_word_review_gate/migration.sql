-- Translation review gate for imported vocabulary.
--
-- Defaults to true so every word that already exists — the 179 hand-authored,
-- hand-reviewed ones — keeps working untouched. Only rows written by the
-- wordlist importer set it false, and those stay hidden from students until a
-- person approves them.
ALTER TABLE "Word" ADD COLUMN "reviewed" BOOLEAN NOT NULL DEFAULT true;

-- Student-facing reads filter on (unitId, reviewed); the admin review queue
-- reads the unreviewed ones. Both are covered by this.
CREATE INDEX "Word_unitId_reviewed_idx" ON "Word"("unitId", "reviewed");
