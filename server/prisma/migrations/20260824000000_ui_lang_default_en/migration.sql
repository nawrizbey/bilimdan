-- English is now the site's primary/default UI language (was 'kaa').
-- Only changes the DEFAULT for future inserts — existing users' saved
-- uiLang values are untouched.
ALTER TABLE "User" ALTER COLUMN "uiLang" SET DEFAULT 'en';
