-- Reshape Class identity from free-text `name` + school-sequential
-- `groupNumber` into (grade, letter, groupNumber) — see
-- docs/admin-panel-spec.md §2. `joinCode` goes with it: nothing self-joins a
-- group any more (decision #1).
--
-- DESTRUCTIVE: this drops `name` and `joinCode`. pg_dump before applying it
-- anywhere with real data.
--
-- The three production rows are remapped by explicit id rather than by
-- parsing `name`. Three rows do not justify a parser, and a parser that
-- silently mis-parses is worse than a mapping that fails loudly if the data
-- ever differs — which is what the guard below is for. On a database with no
-- Class rows (a fresh dev DB) every statement here is a no-op.

-- Must go first: rows 2 and 3 both move to a groupNumber that another row in
-- the same school still holds, so the old constraint has to be gone before
-- the UPDATEs run.
DROP INDEX "Class_schoolId_groupNumber_key";

ALTER TABLE "Class" ADD COLUMN "grade" TEXT;
ALTER TABLE "Class" ADD COLUMN "letter" TEXT;

--  id | name        | groupNumber | -> grade | letter | groupNumber
--   1 | '5-A Klass' | 1           |    '5'   |  'A'   | 1
--   2 | '6-A'       | 2           |    '6'   |  'A'   | 1
--   3 | '6-A'       | 3           |    '6'   |  'A'   | 2
UPDATE "Class" SET "grade" = '5', "letter" = 'A', "groupNumber" = 1 WHERE "id" = 1;
UPDATE "Class" SET "grade" = '6', "letter" = 'A', "groupNumber" = 1 WHERE "id" = 2;
UPDATE "Class" SET "grade" = '6', "letter" = 'A', "groupNumber" = 2 WHERE "id" = 3;

-- Any row the mapping above did not cover is a database whose contents differ
-- from what this migration was written against (verified 2026-08-30). Stop
-- rather than invent a grade: the transaction rolls back and the rows can be
-- mapped by hand.
DO $$
DECLARE unmapped_ids TEXT;
BEGIN
  SELECT string_agg("id"::TEXT, ', ' ORDER BY "id") INTO unmapped_ids
  FROM "Class" WHERE "grade" IS NULL OR "letter" IS NULL;
  IF unmapped_ids IS NOT NULL THEN
    RAISE EXCEPTION 'Class rows % have no grade/letter mapping in this migration — map them explicitly before applying it', unmapped_ids;
  END IF;
END $$;

ALTER TABLE "Class" ALTER COLUMN "grade" SET NOT NULL;
ALTER TABLE "Class" ALTER COLUMN "letter" SET NOT NULL;

-- Dropping joinCode drops "Class_joinCode_key" with it.
ALTER TABLE "Class" DROP COLUMN "name";
ALTER TABLE "Class" DROP COLUMN "joinCode";

CREATE UNIQUE INDEX "Class_schoolId_grade_letter_groupNumber_key" ON "Class"("schoolId", "grade", "letter", "groupNumber");
CREATE INDEX "Class_schoolId_idx" ON "Class"("schoolId");
