-- TASK.md B2: Word.uz was misleadingly named — it has always held Karakalpak
-- text (the app's primary UI language), not Uzbek. Rename it to `kaa` in
-- place (preserves all existing data with no loss) and add fresh nullable
-- `uz` (Uzbek) and `ru` (Russian, unfilled for now) columns.
ALTER TABLE "Word" RENAME COLUMN "uz" TO "kaa";
ALTER TABLE "Word" ADD COLUMN "uz" TEXT;
ALTER TABLE "Word" ADD COLUMN "ru" TEXT;
