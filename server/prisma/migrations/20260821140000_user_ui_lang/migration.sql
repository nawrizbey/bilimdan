-- TASK.md B1: persists a user's UI language choice server-side so it follows
-- the account across devices. Default 'kaa' matches every existing account's
-- actual (only) experience today.
ALTER TABLE "User" ADD COLUMN "uiLang" TEXT NOT NULL DEFAULT 'kaa';
