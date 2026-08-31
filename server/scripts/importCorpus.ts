/**
 * Loads a corpus file built by buildCefrjCorpus.ts into Unit/Word.
 *
 * Everything it writes is `reviewed: false`, so none of it reaches a student
 * until a person has checked the translation. That is the whole reason this
 * import is safe to run against production: it adds work for the review queue,
 * not content for the lessons.
 *
 * Idempotent, and deliberately additive-only. A rerun creates what is missing
 * and touches nothing that exists — a word someone has already translated and
 * approved must never be overwritten by a rerun of the machine import. Units
 * are identified by `titleEn`, which the builder makes unique ("Travel · A2").
 *
 * Usage:  npx tsx scripts/importCorpus.ts <corpus.json> [--apply]
 *         (dry run by default; --apply writes)
 */
import fs from 'node:fs';
import { prismaUnfiltered as prisma } from '../src/db';
import type { CorpusUnit } from './buildCefrjCorpus';

async function main() {
  const [corpusPath, ...flags] = process.argv.slice(2);
  if (!corpusPath) {
    console.error('usage: importCorpus.ts <corpus.json> [--apply]');
    process.exit(1);
  }
  const apply = flags.includes('--apply');
  const corpus: CorpusUnit[] = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));

  // New units go after everything already on the path, so the hand-authored
  // curriculum stays the first thing a student meets.
  const maxOrder = (await prisma.unit.aggregate({ _max: { order: true } }))._max.order ?? 0;
  let nextOrder = maxOrder;

  let unitsCreated = 0;
  let wordsCreated = 0;
  let wordsSkipped = 0;

  for (const cu of corpus) {
    let unit = await prisma.unit.findFirst({ where: { titleEn: cu.titleEn } });
    if (!unit) {
      nextOrder++;
      unitsCreated++;
      if (apply) {
        unit = await prisma.unit.create({
          data: { title: cu.title, titleEn: cu.titleEn, titleUz: cu.titleUz, emoji: cu.emoji, order: nextOrder },
        });
      }
    }

    const existing = unit
      ? new Set((await prisma.word.findMany({ where: { unitId: unit.id }, select: { en: true } })).map((w) => w.en.toLowerCase()))
      : new Set<string>();

    const fresh = cu.words.filter((w) => !existing.has(w.en.toLowerCase()));
    wordsSkipped += cu.words.length - fresh.length;
    wordsCreated += fresh.length;

    if (apply && unit && fresh.length) {
      await prisma.word.createMany({
        data: fresh.map((w, i) => ({
          unitId: unit!.id,
          en: w.en,
          // Empty, not guessed. A wrong Karakalpak gloss is worse than a
          // missing one, and the review screen is what fills these in.
          ipa: '',
          kaa: '',
          uz: null,
          example: '',
          emoji: '',
          order: existing.size + i + 1,
          reviewed: false,
        })),
      });
    }
    console.log(`  ${cu.titleEn.padEnd(44)} +${String(fresh.length).padStart(3)}${cu.words.length - fresh.length ? `  (${cu.words.length - fresh.length} already there)` : ''}`);
  }

  console.log(`\n${apply ? 'imported' : 'WOULD import (dry run — pass --apply)'}: ${unitsCreated} units, ${wordsCreated} words`);
  if (wordsSkipped) console.log(`left alone: ${wordsSkipped} words that already exist`);
  console.log(`every imported word is reviewed:false and invisible to students until reviewed`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
