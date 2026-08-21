-- CreateTable
CREATE TABLE "WordExample" (
    "id" SERIAL NOT NULL,
    "wordId" INTEGER NOT NULL,
    "level" INTEGER NOT NULL,
    "lang" TEXT NOT NULL,
    "sentences" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WordExample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WordExample_wordId_level_lang_key" ON "WordExample"("wordId", "level", "lang");

-- AddForeignKey
ALTER TABLE "WordExample" ADD CONSTRAINT "WordExample_wordId_fkey" FOREIGN KEY ("wordId") REFERENCES "Word"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
