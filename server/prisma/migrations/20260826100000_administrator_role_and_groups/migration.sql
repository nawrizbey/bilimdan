-- Rename the `director` role to `administrator` (same role, expanded scope
-- — see server/src/routes/school.ts). Existing rows keep their identity;
-- Postgres just relabels the enum value.
ALTER TYPE "UserRole" RENAME VALUE 'director' TO 'administrator';

-- "Guruh" number: a human-friendly, sequential-per-school label alongside
-- Class.name (e.g. name "5-A", groupNumber 1). Backfill existing classes in
-- creation order so the one pre-existing class per school becomes group 1
-- deterministically, not arbitrarily.
ALTER TABLE "Class" ADD COLUMN "groupNumber" INTEGER;

UPDATE "Class" c
SET "groupNumber" = sub.rn
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "schoolId" ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Class"
) sub
WHERE c.id = sub.id;

ALTER TABLE "Class" ALTER COLUMN "groupNumber" SET NOT NULL;

CREATE UNIQUE INDEX "Class_schoolId_groupNumber_key" ON "Class"("schoolId", "groupNumber");
