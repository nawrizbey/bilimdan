-- Unit.title was Karakalpak-only; every route serving it (units, learn,
-- topics) passed that one string straight through regardless of the
-- student's chosen UI language. Adds English/Uzbek columns, nullable with
-- Unit.title as the fallback (same convention as Word.uz/ru), and backfills
-- all 18 existing rows deterministically by `order` — mirrors the style of
-- the administrator_role_and_groups migration's backfill.
ALTER TABLE "Unit" ADD COLUMN "titleEn" TEXT;
ALTER TABLE "Unit" ADD COLUMN "titleUz" TEXT;

UPDATE "Unit" SET "titleEn" = 'Unit 1 — Around the World', "titleUz" = '1-mavzu — Dunyo bo''ylab' WHERE "order" = 1;
UPDATE "Unit" SET "titleEn" = 'Unit 2 — Family and Pets', "titleUz" = '2-mavzu — Oila va uy hayvonlari' WHERE "order" = 2;
UPDATE "Unit" SET "titleEn" = 'Unit 3 — On the Playground', "titleUz" = '3-mavzu — O''yin maydonida' WHERE "order" = 3;
UPDATE "Unit" SET "titleEn" = 'Unit 4 — Under the Ocean', "titleUz" = '4-mavzu — Okean ostida' WHERE "order" = 4;
UPDATE "Unit" SET "titleEn" = 'Unit 5 — Gadgets', "titleUz" = '5-mavzu — Elektron qurilmalar' WHERE "order" = 5;
UPDATE "Unit" SET "titleEn" = 'Unit 6 — The Natural World', "titleUz" = '6-mavzu — Tabiiy dunyo' WHERE "order" = 6;
UPDATE "Unit" SET "titleEn" = 'Unit 7 — Helping at Home', "titleUz" = '7-mavzu — Uyda yordam berish' WHERE "order" = 7;
UPDATE "Unit" SET "titleEn" = 'Unit 8 — Feelings', "titleUz" = '8-mavzu — His-tuyg''ular' WHERE "order" = 8;
UPDATE "Unit" SET "titleEn" = 'Unit 9 — Outdoor Sports', "titleUz" = '9-mavzu — Ochiq havo sporti' WHERE "order" = 9;
UPDATE "Unit" SET "titleEn" = 'Unit 10 — Seasons and Weather', "titleUz" = '10-mavzu — Fasllar va ob-havo' WHERE "order" = 10;
UPDATE "Unit" SET "titleEn" = 'Unit 11 — Camping', "titleUz" = '11-mavzu — Kemping' WHERE "order" = 11;
UPDATE "Unit" SET "titleEn" = 'Unit 12 — Talent Show', "titleUz" = '12-mavzu — Talantlar kechasi' WHERE "order" = 12;
UPDATE "Unit" SET "titleEn" = 'Unit 13 — International Food', "titleUz" = '13-mavzu — Xalqaro taomlar' WHERE "order" = 13;
UPDATE "Unit" SET "titleEn" = 'Unit 14 — Music', "titleUz" = '14-mavzu — Musiqa' WHERE "order" = 14;
UPDATE "Unit" SET "titleEn" = 'Unit 15 — Now and Then', "titleUz" = '15-mavzu — Hozir va o''tmish' WHERE "order" = 15;
UPDATE "Unit" SET "titleEn" = 'Unit 16 — The Environment', "titleUz" = '16-mavzu — Atrof-muhit' WHERE "order" = 16;
UPDATE "Unit" SET "titleEn" = 'Unit 17 — Space', "titleUz" = '17-mavzu — Kosmos' WHERE "order" = 17;
UPDATE "Unit" SET "titleEn" = 'Unit 18 — Celebrations', "titleUz" = '18-mavzu — Bayramlar' WHERE "order" = 18;
